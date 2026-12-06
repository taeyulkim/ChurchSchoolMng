import type { SupabaseClient } from '@supabase/supabase-js';
import type { ClassGroup, GroupMember, RosterStudent } from '@/lib/roster';
import type { DutyMap } from '@/lib/worship-duty';

/** 반 편성과 예배위원 서버 동작이 함께 쓰는 조회와 개발용 예시 데이터입니다. */

export interface RosterTeacher {
  id: string;
  name: string;
  department: string | null;
}

export const ROSTER_READ_ONLY = '반 편성과 예배위원은 마스터 관리자만 고칠 수 있습니다.';

const STUDENT_COLUMNS = 'id, name, department, grade, birth_date, is_active, created_at';

/** 명단에 필요한 열만 읽습니다(보호자 연락처 제외). */
export async function fetchPeople(
  supabase: SupabaseClient
): Promise<{ students: RosterStudent[]; teachers: RosterTeacher[] }> {
  const [students, teachers] = await Promise.all([
    supabase.from('students').select(STUDENT_COLUMNS).eq('is_active', true).order('name'),
    supabase.from('profiles').select('id, name, department').eq('status', 'approved').order('name'),
  ]);
  if (students.error) throw students.error;
  if (teachers.error) throw teachers.error;
  return { students: students.data as RosterStudent[], teachers: teachers.data as RosterTeacher[] };
}

const mockStudent = (id: number, name: string, department: string, birthYear: number | null): RosterStudent => ({
  id, name, department, grade: null, is_active: true,
  birth_date: birthYear ? `${birthYear}-05-01` : null,
  created_at: id === 3 ? new Date().toISOString() : '2025-01-01T00:00:00Z',
});

/** Supabase 설정이 없을 때만 쓰는 메모리 데이터 */
export const rosterMock: {
  students: RosterStudent[];
  teachers: RosterTeacher[];
  groups: ClassGroup[];
  members: GroupMember[];
  duties: Record<string, DutyMap>;
} = {
  students: [
    mockStudent(1, '예시하나', '유치부', 2020), mockStudent(2, '예시두리', '어린이부', 2019),
    mockStudent(3, '예시세나', '어린이부', 2018), mockStudent(4, '예시네오', '어린이부', 2017),
    mockStudent(5, '예시다온', '어린이부', 2016), mockStudent(6, '예시여름', '어린이부', 2015),
    mockStudent(7, '예시일곱', '어린이부', 2014), mockStudent(8, '예시여덟', '어린이부', null),
  ],
  teachers: [
    { id: 'mock-1', name: '김관리', department: '어린이부' },
    { id: 'mock-2', name: '이교사', department: '어린이부' },
    { id: 'mock-3', name: '박교사', department: '유치부' },
  ],
  groups: [],
  members: [],
  duties: {},
};
