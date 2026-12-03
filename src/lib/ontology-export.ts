/**
 * 교회학교 관리 시스템 데이터 → 교회 온톨로지 입력 템플릿(CSV) 변환 규칙.
 *
 * 온톨로지 프로젝트(ChurchOntology)의 `tools/importer` 템플릿 열 구성을 그대로 따릅니다.
 * 이 파일은 `scripts/export-ontology-template.mjs`가 Node로 직접 불러와 쓰므로
 * 경로 별칭(@/...)이나 다른 모듈을 가져오지 않는 순수 함수만 둡니다.
 */

export type CsvRow = Record<string, string | number>;

export const MEMBER_HEADERS = [
  'person_id', 'name', 'gender', 'birth_date', 'phone', 'email', 'is_minor', 'status', 'registered_date',
  'privacy_consent', 'faith_stage', 'household_name', 'is_household_head', 'address', 'region_zone',
  'guardian_person_id', 'guardian_relation',
] as const;

export const ORG_ROLE_HEADERS = [
  'ministry_year', 'org_unit_id', 'org_name', 'org_category', 'governance_type', 'person_id', 'role_code',
  'role_title', 'valid_from', 'valid_to',
] as const;

export const CHURCH_SCHOOL_HEADERS = [
  'ministry_year', 'department_id', 'department_name', 'department_type', 'org_unit_id', 'class_id', 'class_name',
  'target_grade', 'room_name', 'student_person_id', 'school_grade', 'teacher_person_id', 'allergy_note', 'emergency_note',
] as const;

export const SOK_GROUP_HEADERS = [
  'ministry_year', 'sok_id', 'sok_number', 'sok_name', 'sokjang_person_id', 'indoja_person_id', 'meeting_day',
  'meeting_time', 'member_person_id', 'member_role', 'joined_date',
] as const;

export const BUDGET_HEADERS = [
  'ministry_year', 'budget_id', 'org_unit_id', 'account_code', 'account_name', 'account_type', 'budget_amount',
  'spent_amount', 'status',
] as const;

export interface StudentInput {
  id: number;
  name: string;
  gender: 'male' | 'female' | null;
  department: string;
  birth_date: string | null;
  grade: string | null;
  parent_name: string | null;
  parent_contact: string | null;
  is_active: boolean;
  created_at: string | null;
}

export interface TeacherInput {
  id: string;
  name: string;
  department: string | null;
  birth_date: string | null;
  created_at: string | null;
  /** 교사 계정에는 성별 정보가 없습니다. 따로 확보한 경우에만 채웁니다. */
  gender?: 'male' | 'female' | null;
}

export interface ExportOptions {
  /** 회기(연도) */
  year: number;
  /** 개인정보동의 칸에 넣을 값. 실제 동의를 확인하기 전에는 'N'을 씁니다. */
  consent: 'Y' | 'N';
}

export interface ExportIssue {
  code: 'TEACHER_GENDER_MISSING' | 'GRADE_UNKNOWN' | 'BIRTH_DATE_MISSING' | 'CONSENT_NOT_CONFIRMED' | 'REGISTERED_DATE_MISSING';
  /** 이름 대신 내보내기용 ID로만 가리킵니다 (개인정보가 점검 목록으로 퍼지지 않게) */
  ref: string;
  message: string;
}

export interface ExportResult {
  members: CsvRow[];
  orgRoles: CsvRow[];
  churchSchool: CsvRow[];
  issues: ExportIssue[];
  counts: { students: number; teachers: number; orgs: number; classes: number; excludedInactive: number };
}

interface DepartmentInfo {
  /** 온톨로지 부서구분 (영유아부/유치부/아동부/중고등부/청년부) */
  type: string;
  deptId: string;
  orgId: string;
  short: string;
  order: number;
}

const DEPARTMENTS: Record<string, DepartmentInfo> = {
  유아부: { type: '영유아부', deptId: 'DEPT_INFANT', orgId: 'ORG_INFANT', short: 'INFANT', order: 0 },
  유치부: { type: '유치부', deptId: 'DEPT_KINDER', orgId: 'ORG_KINDER', short: 'KINDER', order: 1 },
  어린이부: { type: '아동부', deptId: 'DEPT_ELEM', orgId: 'ORG_ELEM', short: 'ELEM', order: 2 },
  청소년부: { type: '중고등부', deptId: 'DEPT_YOUTH', orgId: 'ORG_YOUTH', short: 'YOUTH', order: 3 },
  청년부: { type: '청년부', deptId: 'DEPT_YOUNG', orgId: 'ORG_YOUNG', short: 'YOUNG', order: 4 },
};

const GRADE_CODE: Record<string, string> = {
  영아: 'I', 유치: 'K', 초1: 'E1', 초2: 'E2', 초3: 'E3', 초4: 'E4', 초5: 'E5', 초6: 'E6',
  중1: 'M1', 중2: 'M2', 중3: 'M3', 고1: 'H1', 고2: 'H2', 고3: 'H3', 청년: 'Y',
};

const GRADE_CLASS_NAME: Record<string, string> = {
  영아: '영아', 유치: '유치부', 청년: '청년',
};

function pad(n: number, width: number): string {
  return String(n).padStart(width, '0');
}

/** UTC 시각 문자열 → 한국 날짜 'yyyy-MM-dd' */
export function kstDate(iso: string | null): string {
  if (!iso) return '';
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  return new Date(t + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/**
 * 학년 문자열을 온톨로지 허용 학년(영아/유치/초1~초6/중1~중3/고1~고3/청년)으로 바꿉니다.
 * 적힌 학년을 알아볼 수 없으면 생년월일로 계산합니다 (진급 처리와 같은 기준: 연도 - 출생연도).
 * 둘 다 안 되면 null.
 */
export function normalizeGrade(
  grade: string | null,
  department: string,
  birthDate: string | null,
  year: number
): string | null {
  const text = (grade ?? '').replace(/\s+/g, '');
  if (text) {
    const m = text.match(/^(초|중|고)(?:등)?(?:학교)?([1-6])(?:학년)?$/);
    if (m) {
      const n = Number(m[2]);
      const limit = m[1] === '초' ? 6 : 3;
      if (n >= 1 && n <= limit) return `${m[1]}${n}`;
    }
    if (/^유치/.test(text)) return '유치';
    if (/^영아|^영유아/.test(text)) return '영아';
    if (/^청년/.test(text)) return '청년';
  }

  if (birthDate) {
    const birthYear = Number(birthDate.slice(0, 4));
    if (!Number.isNaN(birthYear)) {
      const age = year - birthYear;
      if (age <= 6) return '유치';
      if (age <= 12) return `초${age - 6}`;
      if (age <= 15) return `중${age - 12}`;
      if (age <= 18) return `고${age - 15}`;
    }
  }

  if (department === '유치부') return '유치';
  return null;
}

function classNameOf(grade: string): string {
  if (GRADE_CLASS_NAME[grade]) return GRADE_CLASS_NAME[grade];
  const n = grade.slice(1);
  if (grade.startsWith('초')) return `초등 ${n}학년`;
  if (grade.startsWith('중')) return `중등 ${n}학년`;
  return `고등 ${n}학년`;
}

function isAdult(birthDate: string | null, year: number): boolean {
  if (!birthDate) return true;
  const birthYear = Number(birthDate.slice(0, 4));
  return Number.isNaN(birthYear) ? true : year - birthYear >= 19;
}

/**
 * 학생·교사 데이터를 온톨로지 입력 템플릿 3개 시트(성도, 조직·직책, 교회학교) 행으로 바꿉니다.
 * - 비활성 학생은 내보내지 않습니다.
 * - 성별·동의처럼 이 시스템에 없는 값은 지어내지 않고, 비우거나 안전한 기본값을 쓰고 issues로 알립니다.
 */
export function buildOntologyRows(
  studentsIn: StudentInput[],
  teachersIn: TeacherInput[],
  options: ExportOptions
): ExportResult {
  const { year, consent } = options;
  const issues: ExportIssue[] = [];

  const students = studentsIn.filter((s) => s.is_active).sort((a, b) => a.id - b.id);
  const excludedInactive = studentsIn.length - students.length;
  const teachers = [...teachersIn].sort(
    (a, b) => (a.created_at ?? '').localeCompare(b.created_at ?? '') || a.id.localeCompare(b.id)
  );

  const members: CsvRow[] = [];
  const churchSchool: CsvRow[] = [];
  const orgDepartments = new Set<string>();
  const classKeys = new Set<string>();

  const blankMember = (): CsvRow => Object.fromEntries(MEMBER_HEADERS.map((h) => [h, '']));

  if (consent === 'N') {
    issues.push({
      code: 'CONSENT_NOT_CONFIRMED',
      ref: '(전체)',
      message: '개인정보동의를 모두 N으로 두었습니다. 동의 확인을 마친 뒤 Y로 바꾸세요.',
    });
  }

  // 교사
  teachers.forEach((t, i) => {
    const personId = `T${pad(i + 1, 3)}`;
    const row = blankMember();
    const registered = kstDate(t.created_at);
    row.person_id = personId;
    row.name = t.name;
    row.gender = t.gender === 'male' ? '남' : t.gender === 'female' ? '여' : '';
    row.birth_date = t.birth_date ?? '';
    row.is_minor = isAdult(t.birth_date, year) ? 'N' : 'Y';
    row.status = '재적';
    row.registered_date = registered;
    row.privacy_consent = consent;
    members.push(row);

    if (!row.gender) {
      issues.push({ code: 'TEACHER_GENDER_MISSING', ref: personId, message: '교사 계정에는 성별이 없습니다. 성별(남/여)을 직접 입력하세요.' });
    }
    if (!registered) {
      issues.push({ code: 'REGISTERED_DATE_MISSING', ref: personId, message: '등록일을 알 수 없습니다. 등록일을 직접 입력하세요.' });
    }
  });

  // 학생
  students.forEach((s) => {
    const personId = `S${pad(s.id, 4)}`;
    const row = blankMember();
    const registered = kstDate(s.created_at);
    row.person_id = personId;
    row.name = s.name;
    row.gender = s.gender === 'male' ? '남' : s.gender === 'female' ? '여' : '';
    row.birth_date = s.birth_date ?? '';
    row.is_minor = 'Y';
    row.status = '재적';
    row.registered_date = registered;
    row.privacy_consent = consent;
    members.push(row);

    if (!s.birth_date) {
      issues.push({ code: 'BIRTH_DATE_MISSING', ref: personId, message: '생년월일이 없습니다.' });
    }
    if (!registered) {
      issues.push({ code: 'REGISTERED_DATE_MISSING', ref: personId, message: '등록일을 알 수 없습니다. 등록일을 직접 입력하세요.' });
    }

    const dept = DEPARTMENTS[s.department];
    if (!dept) return;
    orgDepartments.add(s.department);

    const grade = normalizeGrade(s.grade, s.department, s.birth_date, year);
    if (!grade) {
      issues.push({ code: 'GRADE_UNKNOWN', ref: personId, message: '학년을 알 수 없습니다. 반·학년을 직접 입력하세요.' });
    }
    const gradeCode = grade ? GRADE_CODE[grade] : '';
    const classId = gradeCode ? `CLS_${dept.short}_${gradeCode}` : '';
    if (classId) classKeys.add(classId);

    const parent = [s.parent_name, s.parent_contact].filter((v) => v && v.trim()).join(' ');
    churchSchool.push({
      ministry_year: year,
      department_id: dept.deptId,
      department_name: s.department,
      department_type: dept.type,
      org_unit_id: dept.orgId,
      class_id: classId,
      class_name: grade ? classNameOf(grade) : '',
      target_grade: grade ?? '',
      room_name: '',
      student_person_id: personId,
      school_grade: grade ?? '',
      teacher_person_id: '',
      allergy_note: '',
      emergency_note: parent ? `보호자: ${parent}` : '',
    });
  });

  // 조직·직책: 교사가 속한 부서와 학생이 있는 부서마다 조직 1개
  teachers.forEach((t) => {
    if (t.department && DEPARTMENTS[t.department]) orgDepartments.add(t.department);
  });
  const orgRoles: CsvRow[] = [];
  const orderedDepartments = [...orgDepartments].sort((a, b) => DEPARTMENTS[a].order - DEPARTMENTS[b].order);
  orderedDepartments.forEach((deptName) => {
    const dept = DEPARTMENTS[deptName];
    const base = {
      ministry_year: year,
      org_unit_id: dept.orgId,
      org_name: deptName,
      org_category: '사역부서',
      governance_type: '',
    };
    const deptTeachers = teachers
      .map((t, i) => ({ t, personId: `T${pad(i + 1, 3)}` }))
      .filter(({ t }) => t.department === deptName);

    if (deptTeachers.length === 0) {
      orgRoles.push({ ...base, person_id: '', role_code: '', role_title: '', valid_from: '', valid_to: '' });
    } else {
      deptTeachers.forEach(({ personId }) => {
        orgRoles.push({
          ...base,
          person_id: personId,
          role_code: 'CHURCH_SCHOOL_TEACHER',
          role_title: `${deptName} 교사`,
          valid_from: `${year}-01-01`,
          valid_to: `${year}-12-31`,
        });
      });
    }
  });

  return {
    members,
    orgRoles,
    churchSchool,
    issues,
    counts: {
      students: students.length,
      teachers: teachers.length,
      orgs: orderedDepartments.length,
      classes: classKeys.size,
      excludedInactive,
    },
  };
}

function csvField(value: string | number): string {
  const text = String(value ?? '');
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** 헤더와 행을 CSV 본문으로 만듭니다 (BOM은 파일로 쓸 때 붙입니다). */
export function toCsv(headers: readonly string[], rows: CsvRow[]): string {
  const lines = [headers.join(',')];
  rows.forEach((row) => lines.push(headers.map((h) => csvField(row[h] ?? '')).join(',')));
  return lines.join('\r\n') + '\r\n';
}

export interface OntologyFile {
  name: string;
  /**
   * 파일 본문. BOM은 붙이지 않습니다 - 서버에서 문자열로 보내는 동안 맨 앞의 BOM이 사라지기 때문에,
   * 파일로 저장할 때 `utf8WithBom`으로 BOM 바이트를 직접 붙입니다.
   */
  content: string;
}

/**
 * 문자열을 UTF-8 바이트로 바꾸고 맨 앞에 BOM(EF BB BF)을 붙입니다.
 * Windows 엑셀은 BOM이 있어야 CSV를 UTF-8로 열어서 한글이 깨지지 않습니다.
 */
export function utf8WithBom(text: string): Uint8Array {
  const body = new TextEncoder().encode(text);
  const bytes = new Uint8Array(body.length + 3);
  bytes.set([0xef, 0xbb, 0xbf], 0);
  bytes.set(body, 3);
  return bytes;
}

export interface IssueGroup {
  code: ExportIssue['code'];
  message: string;
  refs: string[];
}

/** 같은 종류의 점검 항목을 묶습니다. */
export function groupIssues(issues: ExportIssue[]): IssueGroup[] {
  const groups = new Map<ExportIssue['code'], IssueGroup>();
  issues.forEach((issue) => {
    const group = groups.get(issue.code) ?? { code: issue.code, message: issue.message, refs: [] };
    group.refs.push(issue.ref);
    groups.set(issue.code, group);
  });
  return [...groups.values()];
}

/** 점검 목록 본문 (이름 없이 내보내기 ID만 적습니다) */
export function reviewText(issues: ExportIssue[]): string {
  return groupIssues(issues)
    .map((g) => `[${g.code}] ${g.message}\n  대상 ${g.refs.length}건: ${g.refs.slice(0, 30).join(', ')}${g.refs.length > 30 ? ' …' : ''}`)
    .join('\n\n');
}

/** 온톨로지 입력 템플릿 CSV 5종(속회·예산은 제목 줄만)과 점검 목록 파일 */
export function buildOntologyFiles(result: ExportResult): OntologyFile[] {
  const review = reviewText(result.issues);
  return [
    { name: '01_members.csv', content: toCsv(MEMBER_HEADERS, result.members) },
    { name: '02_org_roles.csv', content: toCsv(ORG_ROLE_HEADERS, result.orgRoles) },
    { name: '03_church_school.csv', content: toCsv(CHURCH_SCHOOL_HEADERS, result.churchSchool) },
    { name: '04_sok_groups.csv', content: toCsv(SOK_GROUP_HEADERS, []) },
    { name: '05_budgets.csv', content: toCsv(BUDGET_HEADERS, []) },
    { name: '_점검목록.txt', content: (review || '점검할 항목이 없습니다.') + '\n' },
  ];
}
