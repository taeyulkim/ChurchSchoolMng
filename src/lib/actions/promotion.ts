'use server';

import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';
import { ActionResponse } from './types';
import { handleSupabaseError } from './utils';
import { isMasterAdmin } from './user';
import { Database } from '@/lib/supabase/database.types';
import { getKstNow } from '@/lib/date-kst';
import { computePromotion } from '@/lib/promotion-rules';

type StudentRow = Database['public']['Tables']['students']['Row'];
type Department = StudentRow['department'];

export interface PromotionChange {
  studentId: number;
  name: string;
  fromDepartment: Department;
  fromGrade: string | null;
  toDepartment: Department;
  toGrade: string | null;
  departmentChanged: boolean;
}

export interface MissingBirthDateStudent {
  studentId: number;
  name: string;
  department: Department;
}

export interface GraduatingStudent {
  studentId: number;
  name: string;
  department: Department;
  grade: string | null;
  age: number;
}

export interface PromotionPreview {
  year: number;
  changes: PromotionChange[];
  /** 만 19세 이상: 진급 적용 시 비활성화됩니다 (기록은 남고 '비활성 학생'에서 되살릴 수 있음) */
  graduates: GraduatingStudent[];
  missingBirthDate: MissingBirthDateStudent[];
}

async function buildPreview(): Promise<ActionResponse<PromotionPreview>> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from('students')
      .select('*')
      .eq('is_active', true);

    if (error) return handleSupabaseError(error);

    const students = (data ?? []) as StudentRow[];
    const year = getKstNow().getFullYear();
    const changes: PromotionChange[] = [];
    const graduates: GraduatingStudent[] = [];
    const missingBirthDate: MissingBirthDateStudent[] = [];

    students.forEach((s) => {
      if (!s.birth_date) {
        missingBirthDate.push({ studentId: s.id, name: s.name, department: s.department });
        return;
      }
      const result = computePromotion(s.birth_date, year);
      if (result.kind === 'graduate') {
        graduates.push({ studentId: s.id, name: s.name, department: s.department, grade: s.grade, age: result.age });
        return;
      }
      const { department, grade } = result;
      if (department !== s.department || grade !== s.grade) {
        changes.push({
          studentId: s.id,
          name: s.name,
          fromDepartment: s.department,
          fromGrade: s.grade,
          toDepartment: department,
          toGrade: grade,
          departmentChanged: department !== s.department,
        });
      }
    });

    changes.sort((a, b) => a.name.localeCompare(b.name, 'ko'));
    graduates.sort((a, b) => a.name.localeCompare(b.name, 'ko'));
    missingBirthDate.sort((a, b) => a.name.localeCompare(b.name, 'ko'));

    return { success: true, data: { year, changes, graduates, missingBirthDate } };
  } catch (err) {
    return handleSupabaseError(err);
  }
}

/**
 * 매년 진급 처리 미리보기 (마스터 관리자 전용).
 * 실제로 값을 바꾸지 않고, 지금 실행하면 무엇이 바뀔지만 계산합니다.
 */
export async function previewYearlyPromotion(): Promise<ActionResponse<PromotionPreview>> {
  if (!(await isMasterAdmin())) {
    return { success: false, error: '학년/부서 진급 처리는 마스터 관리자만 가능합니다.' };
  }
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
    return { success: true, data: { year: getKstNow().getFullYear(), changes: [], graduates: [], missingBirthDate: [] } };
  }
  return buildPreview();
}

/**
 * 매년 진급 처리 실행 (마스터 관리자 전용).
 * 미리보기와 동일한 계산으로 실제 학생 department/grade를 갱신하고,
 * 만 19세 이상 학생은 비활성화합니다 (출석/달란트 기록은 그대로 남습니다).
 */
export async function applyYearlyPromotion(): Promise<ActionResponse<{ count: number; deactivated: number; failed: number }>> {
  if (!(await isMasterAdmin())) {
    return { success: false, error: '학년/부서 진급 처리는 마스터 관리자만 가능합니다.' };
  }

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
    return { success: true, data: { count: 0, deactivated: 0, failed: 0 } };
  }

  const previewRes = await buildPreview();
  if (!previewRes.success || !previewRes.data) {
    return { success: false, error: previewRes.error };
  }

  const { changes, graduates } = previewRes.data;
  if (changes.length === 0 && graduates.length === 0) {
    return { success: true, data: { count: 0, deactivated: 0, failed: 0 } };
  }

  const supabase = await createClient();
  let count = 0;
  let deactivated = 0;
  let failed = 0;

  for (const change of changes) {
    const { error } = await supabase
      .from('students')
      .update({ department: change.toDepartment, grade: change.toGrade } as never)
      .eq('id', change.studentId);

    if (error) {
      console.error(error);
      failed++;
    } else {
      count++;
    }
  }

  for (const g of graduates) {
    const { error } = await supabase
      .from('students')
      .update({ is_active: false } as never)
      .eq('id', g.studentId);

    if (error) {
      console.error(error);
      failed++;
    } else {
      deactivated++;
    }
  }

  revalidatePath('/students');
  revalidatePath('/dashboard');
  revalidatePath('/settings/promotion');

  return { success: true, data: { count, deactivated, failed } };
}
