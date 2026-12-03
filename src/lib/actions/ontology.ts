'use server';

import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';
import { ActionResponse } from './types';
import { handleSupabaseError } from './utils';
import { isMasterAdmin } from './user';
import {
  buildOntologyRows,
  buildOntologyFiles,
  groupIssues,
  type ExportResult,
  type OntologyFile,
  type StudentInput,
  type TeacherInput,
} from '@/lib/ontology-export';

// 교회 온톨로지 입력 템플릿 내보내기 (마스터 관리자 전용).
// 학생·교사의 실명과 연락처가 나가는 기능이라, 호출할 때마다 서버에서 마스터 관리자인지 다시 확인합니다.

const NOT_MASTER = '온톨로지 내보내기는 마스터 관리자만 할 수 있습니다.';

export type OntologyConsent = 'Y' | 'N';
export type TeacherGender = 'male' | 'female';

export interface OntologyTeacher {
  id: string;
  name: string;
  department: string | null;
  gender: TeacherGender | null;
}

export interface OntologyIssueGroup {
  code: string;
  message: string;
  count: number;
  /** 이름 대신 내보내기 ID (S0001, T001). 많으면 앞쪽만 */
  refs: string[];
}

export interface OntologyPreview {
  year: number;
  consent: OntologyConsent;
  counts: ExportResult['counts'];
  teachers: OntologyTeacher[];
  /** 성별을 아직 고르지 않은 교사 수 - 0이 되어야 내려받을 수 있습니다 */
  teachersMissingGender: number;
  issues: OntologyIssueGroup[];
}

function validateOptions(year: number, consent: string): string | null {
  if (!Number.isInteger(year) || year < 2000 || year > 2100) return '회기는 4자리 연도여야 합니다.';
  if (consent !== 'Y' && consent !== 'N') return '개인정보동의는 Y 또는 N이어야 합니다.';
  return null;
}

interface SourceData {
  students: StudentInput[];
  teachers: (TeacherInput & { gender: TeacherGender | null })[];
}

/** 1,000줄 제한에 걸리지 않게 나눠서 모두 읽습니다. */
async function fetchAll<T>(build: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build(from, from + 999);
    if (error) throw error;
    const page = (data ?? []) as T[];
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}

async function loadSource(): Promise<SourceData> {
  const supabase = await createClient();
  const students = await fetchAll<StudentInput>((from, to) =>
    supabase
      .from('students')
      .select('id, name, gender, department, birth_date, grade, parent_name, parent_contact, is_active, created_at')
      .order('id')
      .range(from, to)
  );
  const teachers = await fetchAll<SourceData['teachers'][number]>((from, to) =>
    supabase
      .from('profiles')
      .select('id, name, department, birth_date, created_at, gender')
      .eq('status', 'approved')
      .order('created_at')
      .order('id')
      .range(from, to)
  );
  return { students, teachers };
}

function build(source: SourceData, year: number, consent: OntologyConsent): ExportResult {
  return buildOntologyRows(source.students, source.teachers, { year, consent });
}

/** 내보낼 내용을 미리 보여줍니다 (파일은 만들지 않습니다). 교사별 성별 선택 목록도 함께 돌려줍니다. */
export async function getOntologyPreview(year: number, consent: OntologyConsent): Promise<ActionResponse<OntologyPreview>> {
  try {
    if (!(await isMasterAdmin())) return { success: false, error: NOT_MASTER };
    const invalid = validateOptions(year, consent);
    if (invalid) return { success: false, error: invalid };
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
      return { success: false, error: '개발용 목업 환경에서는 내보낼 수 없습니다.' };
    }

    const source = await loadSource();
    const result = build(source, year, consent);

    const teachers: OntologyTeacher[] = source.teachers.map((t) => ({
      id: t.id,
      name: t.name,
      department: t.department,
      gender: t.gender === 'male' || t.gender === 'female' ? t.gender : null,
    }));

    return {
      success: true,
      data: {
        year,
        consent,
        counts: result.counts,
        teachers,
        teachersMissingGender: teachers.filter((t) => !t.gender).length,
        issues: groupIssues(result.issues).map((g) => ({
          code: g.code,
          message: g.message,
          count: g.refs.length,
          refs: g.refs.slice(0, 10),
        })),
      },
    };
  } catch (err) {
    return handleSupabaseError(err);
  }
}

/** 교사 한 명의 성별을 저장합니다. 한 번 저장하면 다음 내보내기부터는 다시 고르지 않아도 됩니다. */
export async function setTeacherGender(profileId: string, gender: TeacherGender): Promise<ActionResponse<{ id: string; gender: TeacherGender }>> {
  try {
    if (!(await isMasterAdmin())) return { success: false, error: NOT_MASTER };
    if (gender !== 'male' && gender !== 'female') return { success: false, error: '성별은 남 또는 여로 선택해 주세요.' };
    if (!profileId) return { success: false, error: '교사를 찾지 못했습니다.' };
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
      return { success: false, error: '개발용 목업 환경에서는 저장할 수 없습니다.' };
    }

    const supabase = await createClient();
    const { data, error } = await supabase
      .from('profiles')
      .update({ gender } as never)
      .eq('id', profileId)
      .select('id, gender')
      .single();

    if (error) return handleSupabaseError(error);

    revalidatePath('/settings/ontology-export');
    return { success: true, data: data as unknown as { id: string; gender: TeacherGender } };
  } catch (err) {
    return handleSupabaseError(err);
  }
}

export interface OntologyDownload {
  year: number;
  files: OntologyFile[];
}

/**
 * 온톨로지 입력 템플릿 CSV 묶음을 만듭니다.
 * 교사 성별이 비어 있으면 온톨로지 적재가 중간에 멈추므로, 파일을 만들지 않고 돌려보냅니다.
 */
export async function downloadOntologyExport(year: number, consent: OntologyConsent): Promise<ActionResponse<OntologyDownload>> {
  try {
    if (!(await isMasterAdmin())) return { success: false, error: NOT_MASTER };
    const invalid = validateOptions(year, consent);
    if (invalid) return { success: false, error: invalid };
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
      return { success: false, error: '개발용 목업 환경에서는 내보낼 수 없습니다.' };
    }

    const source = await loadSource();
    const missing = source.teachers.filter((t) => t.gender !== 'male' && t.gender !== 'female').length;
    if (missing > 0) {
      return { success: false, error: `교사 ${missing}명의 성별을 먼저 선택해 주세요.` };
    }

    return { success: true, data: { year, files: buildOntologyFiles(build(source, year, consent)) } };
  } catch (err) {
    return handleSupabaseError(err);
  }
}
