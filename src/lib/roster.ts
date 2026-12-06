import type { Department } from '@/lib/departments';
import { normalizeGrade } from '@/lib/ontology-export';
import { computePromotion } from '@/lib/promotion-rules';

export type GroupKind = 'class' | 'team';

export const GROUP_KIND_LABEL: Record<GroupKind, string> = { class: '분반', team: '모둠' };

export interface GroupTeacher {
  profile_id: string | null;
  name: string;
}

export interface ClassGroup {
  id: number;
  year: number;
  department: string;
  kind: GroupKind;
  name: string;
  sort_order: number;
  teachers: GroupTeacher[];
}

export interface GroupMember {
  student_id: number;
  year: number;
  kind: GroupKind;
  group_id: number;
}

/** 반 편성에 필요한 학생 정보. 보호자 연락처는 다루지 않습니다. */
export interface RosterStudent {
  id: number;
  name: string;
  department: string;
  grade: string | null;
  birth_date: string | null;
  is_active: boolean;
  created_at: string | null;
}

export interface Placement {
  department: string;
  grade: string | null;
  /** 아직 진급 전이라 생년월일로 미리 계산한 값인지 */
  estimated: boolean;
  missingBirthDate: boolean;
}

export type PlacedStudent = RosterStudent & { placement: Placement };

const NEW_FRIEND_DAYS = 56;
const DAY_MS = 24 * 60 * 60 * 1000;
const GRADE_ORDER = ['영아', '유치', '초1', '초2', '초3', '초4', '초5', '초6', '중1', '중2', '중3', '고1', '고2', '고3', '청년'];

/** 12월에는 다음 해 반을 짜므로 내년을 기본으로 보여줍니다. */
export function defaultRosterYear(now: Date): number {
  return now.getMonth() === 11 ? now.getFullYear() + 1 : now.getFullYear();
}

function currentGrade(student: RosterStudent, year: number): string | null {
  const plain = (student.grade ?? '').replace(/\s+/g, '').match(/^([1-6])학년$/);
  if (plain && student.department === '어린이부') return `초${plain[1]}`;
  return normalizeGrade(student.grade, student.department, student.birth_date, year);
}

/**
 * 해당 연도에 학생이 속할 부서와 학년.
 * 다음 해 이후는 진급 처리와 같은 기준으로 미리 계산하고, 졸업할 학생은 null을 돌려줍니다.
 */
export function placementFor(student: RosterStudent, year: number, currentYear: number): Placement | null {
  if (year <= currentYear) {
    return {
      department: student.department,
      grade: currentGrade(student, currentYear),
      estimated: false,
      missingBirthDate: !student.birth_date,
    };
  }
  if (!student.birth_date) {
    return { department: student.department, grade: null, estimated: false, missingBirthDate: true };
  }
  const result = computePromotion(student.birth_date, year);
  if (result.kind === 'graduate') return null;
  return {
    department: result.department satisfies Department,
    grade: result.grade ?? '유치',
    estimated: true,
    missingBirthDate: false,
  };
}

function compareStudents(a: PlacedStudent, b: PlacedStudent): number {
  const rank = (s: PlacedStudent) => {
    const index = GRADE_ORDER.indexOf(s.placement.grade ?? '');
    return index === -1 ? GRADE_ORDER.length : index;
  };
  return rank(a) - rank(b) || a.name.localeCompare(b.name, 'ko');
}

export function buildRosterBoard(input: {
  students: RosterStudent[];
  groups: ClassGroup[];
  members: GroupMember[];
  department: string;
  year: number;
  currentYear: number;
  kind: GroupKind;
}): { groups: (ClassGroup & { students: PlacedStudent[] })[]; unassigned: PlacedStudent[] } {
  const { students, members, department, year, currentYear, kind } = input;
  const groups = input.groups
    .filter((g) => g.department === department && g.year === year && g.kind === kind)
    .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name, 'ko', { numeric: true }))
    .map((g) => ({ ...g, students: [] as PlacedStudent[] }));
  const groupById = new Map(groups.map((g) => [g.id, g]));
  const groupIdByStudent = new Map(
    members.filter((m) => m.year === year && m.kind === kind).map((m) => [m.student_id, m.group_id])
  );
  const unassigned: PlacedStudent[] = [];

  for (const student of students) {
    if (!student.is_active) continue;
    const placement = placementFor(student, year, currentYear);
    const assignedId = groupIdByStudent.get(student.id);

    if (assignedId !== undefined) {
      // 이미 배정한 학생은 진급 처리 전이라 부서가 달라도 반에서 사라지지 않게 합니다.
      groupById.get(assignedId)?.students.push({
        ...student,
        placement: placement ?? {
          department: student.department, grade: null, estimated: false, missingBirthDate: !student.birth_date,
        },
      });
      continue;
    }
    if (placement?.department === department) unassigned.push({ ...student, placement });
  }

  groups.forEach((g) => g.students.sort(compareStudents));
  unassigned.sort(compareStudents);
  return { groups, unassigned };
}

/** 등록한 지 8주(56일) 이내인 학생 */
export function isNewFriend(createdAt: string | null, now: Date): boolean {
  if (!createdAt) return false;
  return now.getTime() - new Date(createdAt).getTime() <= NEW_FRIEND_DAYS * DAY_MS;
}
