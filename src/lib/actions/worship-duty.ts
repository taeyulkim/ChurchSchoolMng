'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import type { RosterStudent } from '@/lib/roster';
import { DUTY_ROLES, dutyKey, type DutyChange, type DutyMap, type DutyRole, type DutyValue } from '@/lib/worship-duty';
import { fetchPeople, ROSTER_READ_ONLY, rosterMock, type RosterTeacher } from './roster-data';
import { ActionResponse } from './types';
import { isMasterAdmin } from './user';
import { handleSupabaseError } from './utils';

export interface WorshipDutyData {
  duties: DutyMap;
  students: RosterStudent[];
  teachers: RosterTeacher[];
  canEdit: boolean;
}

/** 1월에 지난달 담당자를 가져올 수 있도록 작년 12월부터 읽습니다. */
export async function getWorshipDuties(department: string, year: number): Promise<ActionResponse<WorshipDutyData>> {
  try {
    const canEdit = await isMasterAdmin();
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
      const { students, teachers } = rosterMock;
      return { success: true, data: { duties: rosterMock.duties[department] ?? {}, students, teachers, canEdit } };
    }

    const supabase = await createClient();
    const [people, rows] = await Promise.all([
      fetchPeople(supabase),
      supabase
        .from('worship_duties')
        .select('duty_date, role, profile_id, student_id, name')
        .eq('department', department)
        .gte('duty_date', `${year - 1}-12-01`)
        .lte('duty_date', `${year}-12-31`),
    ]);
    if (rows.error) return handleSupabaseError(rows.error);

    const duties: DutyMap = {};
    for (const row of rows.data as ({ duty_date: string; role: DutyRole } & DutyValue)[]) {
      duties[dutyKey(row.duty_date, row.role)] = {
        profile_id: row.profile_id, student_id: row.student_id, name: row.name,
      };
    }
    return { success: true, data: { ...people, duties, canEdit } };
  } catch (err) {
    return handleSupabaseError(err);
  }
}

function changeError({ duty_date, role, value }: DutyChange): string | null {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(duty_date) ? new Date(`${duty_date}T00:00:00Z`) : null;
  if (!date || date.getUTCDay() !== 0) return '예배위원은 주일 날짜에만 저장할 수 있습니다.';
  if (!DUTY_ROLES.some((r) => r.key === role)) return '알 수 없는 예배 순서입니다.';
  if (value && !value.name.trim()) return '예배위원 이름을 입력하세요.';
  return null;
}

/** 바뀐 칸만 저장하고, 저장한 칸 수를 돌려줍니다. */
export async function saveWorshipDuties(department: string, changes: DutyChange[]): Promise<ActionResponse<number>> {
  try {
    if (!(await isMasterAdmin())) return { success: false, error: ROSTER_READ_ONLY };
    const invalid = changes.map(changeError).find(Boolean);
    if (invalid) return { success: false, error: invalid };
    if (changes.length === 0) return { success: true, data: 0 };

    const filled = changes.flatMap(({ duty_date, role, value }) =>
      value ? [{ duty_date, role, ...value, name: value.name.trim() }] : []
    );
    const cleared = changes.filter((c) => !c.value);

    if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
      const map = { ...rosterMock.duties[department] };
      filled.forEach(({ duty_date, role, ...value }) => { map[dutyKey(duty_date, role)] = value; });
      cleared.forEach((c) => { delete map[dutyKey(c.duty_date, c.role)]; });
      rosterMock.duties[department] = map;
    } else {
      const supabase = await createClient();
      if (filled.length > 0) {
        const updated_at = new Date().toISOString();
        const { error } = await supabase
          .from('worship_duties')
          .upsert(filled.map((row) => ({ ...row, department, updated_at })) as never, {
            onConflict: 'department,duty_date,role',
          });
        if (error) return handleSupabaseError(error);
      }
      const removed = await Promise.all(
        cleared.map((c) =>
          supabase
            .from('worship_duties')
            .delete()
            .eq('department', department)
            .eq('duty_date', c.duty_date)
            .eq('role', c.role)
        )
      );
      const failed = removed.find((r) => r.error);
      if (failed) return handleSupabaseError(failed.error);
    }
    revalidatePath('/duties');
    return { success: true, data: changes.length };
  } catch (err) {
    return handleSupabaseError(err);
  }
}
