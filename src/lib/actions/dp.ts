'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import {
  DEFAULT_DP_RULES, DP_WEEKLY_CODES,
  type DpExtraCode, type DpKind, type DpRule, type MissionKey, type MissionTrack, type WeekSaved, type WeekStudent,
} from '@/lib/dp';
import { dpMock, dpMockRpc } from './dp-store';
import { rosterMock } from './roster-data';
import { ActionResponse } from './types';
import { getCurrentProfile, isMasterAdmin } from './user';
import { handleSupabaseError } from './utils';

/** DP는 어린이부에서만 쓴다. */
const DEPARTMENT = '어린이부';
const NO_WRITE = 'DP는 어린이부 교사 중 달란트 권한이 있는 분과 관리자만 기록할 수 있습니다.';
const NO_PROMOTE = '승급은 관리자만 처리할 수 있습니다.';
const NO_RULES = 'DP 기준표는 마스터 관리자만 고칠 수 있습니다.';

export interface DpAccess {
  canWrite: boolean;
  canPromote: boolean;
  canEditRules: boolean;
}

export interface DpGroup {
  id: number;
  name: string;
}

export interface DpWeekData extends DpAccess {
  /** 실제로 연 분반 ('auto'로 열면 첫 분반, 분반이 없으면 전체) */
  group: DpGroupFilter;
  rules: DpRule[];
  groups: DpGroup[];
  students: WeekStudent[];
  saved: WeekSaved[];
  presentIds: number[];
}

export interface DpMissionsData extends DpAccess {
  rules: DpRule[];
  students: WeekStudent[];
  groups: DpGroup[];
  members: { student_id: number; group_id: number }[];
  missions: { student_id: number; level: number; mission: MissionKey; track: MissionTrack; completed_on: string }[];
  promotions: { student_id: number; level: number; promoted_on: string }[];
}

export interface DpStatusData extends DpAccess {
  students: WeekStudent[];
  summary: { student_id: number; accumulated: number; balance: number }[];
  promotions: { student_id: number; level: number }[];
  teams: DpGroup[];
  teamMembers: { student_id: number; group_id: number }[];
}

export interface DpHistoryEntry {
  id: number;
  activity_date: string;
  code: string;
  points: number;
  kind: DpKind;
  reason: string;
  corrects_id: number | null;
  created_at: string;
  recorded_by_name: string;
}

/** 분반 id, 전체('all'), 분반 없는 학생('none') */
export type DpGroupFilter = number | 'all' | 'none';

const isMock = () => !process.env.NEXT_PUBLIC_SUPABASE_URL;

async function access(): Promise<DpAccess> {
  if (await isMasterAdmin()) return { canWrite: true, canPromote: true, canEditRules: true };
  const res = await getCurrentProfile();
  const p = res.success ? res.data : null;
  const approved = p?.status === 'approved';
  const admin = approved && p?.role === 'admin';
  const talent = (p?.permissions as Record<string, unknown> | null | undefined)?.talent === true;
  return { canWrite: admin || (approved && p?.department === DEPARTMENT && talent), canPromote: admin, canEditRules: false };
}

/** DB 함수 호출. 개발용(설정 없음)일 때는 같은 규칙의 메모리 데이터로 처리한다. */
async function callRpc<T>(name: string, args: Record<string, unknown>): Promise<ActionResponse<T>> {
  const { data, error } = isMock()
    ? dpMockRpc(name, args)
    : await (await createClient()).rpc(name as never, args as never);
  if (error) return handleSupabaseError(error);
  return { success: true, data: data as T };
}

async function readRules(supabase: Awaited<ReturnType<typeof createClient>> | null): Promise<DpRule[]> {
  if (!supabase) return dpMock.rules;
  const { data, error } = await supabase.from('dp_rules').select('code, label, min_points, max_points, sort_order').order('sort_order');
  return !error && data && data.length > 0 ? (data as DpRule[]) : DEFAULT_DP_RULES;
}

async function readStudents(supabase: Awaited<ReturnType<typeof createClient>> | null): Promise<WeekStudent[]> {
  if (!supabase) return rosterMock.students.filter((s) => s.department === DEPARTMENT && s.is_active).map(({ id, name }) => ({ id, name }));
  const { data, error } = await supabase.from('students').select('id, name').eq('department', DEPARTMENT).eq('is_active', true).order('name');
  if (error) throw error;
  return data as WeekStudent[];
}

async function readGroups(
  supabase: Awaited<ReturnType<typeof createClient>> | null,
  year: number,
  kind: 'class' | 'team',
): Promise<{ groups: DpGroup[]; members: { student_id: number; group_id: number }[] }> {
  if (!supabase) {
    const groups = rosterMock.groups.filter((g) => g.department === DEPARTMENT && g.year === year && g.kind === kind).sort((a, b) => a.sort_order - b.sort_order);
    const ids = new Set(groups.map((g) => g.id));
    return { groups: groups.map(({ id, name }) => ({ id, name })), members: rosterMock.members.filter((m) => ids.has(m.group_id)) };
  }
  const [groups, members] = await Promise.all([
    supabase.from('class_groups').select('id, name, sort_order').eq('department', DEPARTMENT).eq('year', year).eq('kind', kind).order('sort_order'),
    supabase.from('class_group_members').select('student_id, group_id').eq('year', year).eq('kind', kind),
  ]);
  if (groups.error) throw groups.error;
  if (members.error) throw members.error;
  const ids = new Set((groups.data as DpGroup[]).map((g) => g.id));
  return {
    groups: (groups.data as DpGroup[]).map(({ id, name }) => ({ id, name })),
    members: (members.data as { student_id: number; group_id: number }[]).filter((m) => ids.has(m.group_id)),
  };
}

const client = async () => (isMock() ? null : await createClient());
const yearOf = (date: string) => Number(date.slice(0, 4));

// --- 주일 입력 ---

export async function getDpWeek(date: string, requested: DpGroupFilter | 'auto'): Promise<ActionResponse<DpWeekData>> {
  try {
    const supabase = await client();
    const [acc, rules, allStudents, classes] = await Promise.all([
      access(), readRules(supabase), readStudents(supabase), readGroups(supabase, yearOf(date), 'class'),
    ]);

    let rows: { student_id: number; code: string; points: number }[];
    let present: number[];
    if (!supabase) {
      rows = dpMock.tx.filter((t) => t.activity_date === date);
      present = [];
    } else {
      const [tx, attendance] = await Promise.all([
        supabase.from('dp_transactions').select('student_id, code, points').eq('activity_date', date).in('code', [...DP_WEEKLY_CODES]),
        supabase.from('attendance').select('student_id, is_present').eq('attendance_date', date).eq('is_present', true),
      ]);
      if (tx.error) return handleSupabaseError(tx.error);
      if (attendance.error) return handleSupabaseError(attendance.error);
      rows = tx.data as typeof rows;
      present = (attendance.data as { student_id: number }[]).map((a) => a.student_id);
    }

    const group: DpGroupFilter = requested === 'auto' ? (classes.groups[0]?.id ?? 'all') : requested;
    const placed = new Set(classes.members.map((m) => m.student_id));
    const inGroup = new Set(classes.members.filter((m) => m.group_id === group).map((m) => m.student_id));
    const students = allStudents.filter((s) => (group === 'all' ? true : group === 'none' ? !placed.has(s.id) : inGroup.has(s.id)));
    const ids = new Set(students.map((s) => s.id));

    const saved: WeekSaved[] = [];
    for (const row of rows) {
      if (!ids.has(row.student_id) || !(DP_WEEKLY_CODES as readonly string[]).includes(row.code)) continue;
      const found = saved.find((s) => s.student_id === row.student_id && s.code === row.code);
      if (found) found.points += row.points;
      else saved.push({ student_id: row.student_id, code: row.code as WeekSaved['code'], points: row.points });
    }

    return {
      success: true,
      data: { ...acc, group, rules, groups: classes.groups, students, saved, presentIds: present.filter((id) => ids.has(id)) },
    };
  } catch (err) {
    return handleSupabaseError(err);
  }
}

export async function saveDpWeek(
  date: string,
  entries: { student_id: number; code: string; points: number }[],
): Promise<ActionResponse<{ written: number }>> {
  if (!(await access()).canWrite) return { success: false, error: NO_WRITE };
  if (entries.length === 0) return { success: true, data: { written: 0 } };
  const res = await callRpc<number>('dp_save_week', { p_date: date, p_entries: entries });
  if (!res.success) return { success: false, error: res.error };
  revalidatePath('/dp');
  return { success: true, data: { written: res.data ?? 0 } };
}

export async function grantDp(input: {
  studentIds: number[];
  date: string;
  code: DpExtraCode;
  points: number;
  reason: string;
}): Promise<ActionResponse<{ granted: number }>> {
  if (!(await access()).canWrite) return { success: false, error: NO_WRITE };
  const res = await callRpc<number>('dp_grant', {
    p_student_ids: input.studentIds, p_date: input.date, p_code: input.code, p_points: input.points, p_reason: input.reason.trim() || null,
  });
  if (!res.success) return { success: false, error: res.error };
  revalidatePath('/dp');
  return { success: true, data: { granted: res.data ?? 0 } };
}

export async function cancelDp(txId: number, reason = ''): Promise<ActionResponse<null>> {
  if (!(await access()).canWrite) return { success: false, error: NO_WRITE };
  const res = await callRpc<number>('dp_cancel', { p_tx_id: txId, p_reason: reason.trim() || null });
  if (!res.success) return { success: false, error: res.error };
  revalidatePath('/dp');
  return { success: true, data: null };
}

export async function spendDp(input: { studentId: number; date: string; points: number; reason: string }): Promise<ActionResponse<{ balance: number }>> {
  if (!(await access()).canWrite) return { success: false, error: NO_WRITE };
  const res = await callRpc<number>('dp_use', { p_student_id: input.studentId, p_date: input.date, p_points: input.points, p_reason: input.reason });
  if (!res.success) return { success: false, error: res.error };
  revalidatePath('/dp');
  return { success: true, data: { balance: res.data ?? 0 } };
}

// --- 미션과 승급 ---

export async function getDpMissions(year: number): Promise<ActionResponse<DpMissionsData>> {
  try {
    const supabase = await client();
    const [acc, rules, students, classes] = await Promise.all([
      access(), readRules(supabase), readStudents(supabase), readGroups(supabase, year, 'class'),
    ]);
    let missions: DpMissionsData['missions'];
    let promotions: DpMissionsData['promotions'];
    if (!supabase) {
      missions = dpMock.missions.filter((m) => m.year === year);
      promotions = dpMock.promotions.filter((p) => p.year === year);
    } else {
      const [m, p] = await Promise.all([
        supabase.from('dp_missions').select('student_id, level, mission, track, completed_on').eq('year', year),
        supabase.from('dp_promotions').select('student_id, level, promoted_on').eq('year', year),
      ]);
      if (m.error) return handleSupabaseError(m.error);
      if (p.error) return handleSupabaseError(p.error);
      missions = m.data as DpMissionsData['missions'];
      promotions = p.data as DpMissionsData['promotions'];
    }
    return { success: true, data: { ...acc, rules, students, groups: classes.groups, members: classes.members, missions, promotions } };
  } catch (err) {
    return handleSupabaseError(err);
  }
}

export async function completeMission(input: {
  studentId: number; year: number; level: number; mission: MissionKey; track: MissionTrack; points: number; date: string;
}): Promise<ActionResponse<null>> {
  if (!(await access()).canWrite) return { success: false, error: NO_WRITE };
  const res = await callRpc<null>('dp_complete_mission', {
    p_student_id: input.studentId, p_year: input.year, p_level: input.level, p_mission: input.mission,
    p_track: input.track, p_points: input.points, p_date: input.date,
  });
  if (res.success) revalidatePath('/dp');
  return res.success ? { success: true, data: null } : { success: false, error: res.error };
}

export async function cancelMission(input: { studentId: number; year: number; level: number; mission: MissionKey }): Promise<ActionResponse<null>> {
  if (!(await access()).canWrite) return { success: false, error: NO_WRITE };
  const res = await callRpc<null>('dp_cancel_mission', {
    p_student_id: input.studentId, p_year: input.year, p_level: input.level, p_mission: input.mission,
  });
  if (res.success) revalidatePath('/dp');
  return res.success ? { success: true, data: null } : { success: false, error: res.error };
}

export async function promote(input: { studentId: number; year: number; level: number; date: string }): Promise<ActionResponse<null>> {
  if (!(await access()).canPromote) return { success: false, error: NO_PROMOTE };
  const res = await callRpc<null>('dp_promote', { p_student_id: input.studentId, p_year: input.year, p_level: input.level, p_date: input.date });
  if (res.success) revalidatePath('/dp');
  return res.success ? { success: true, data: null } : { success: false, error: res.error };
}

export async function cancelPromotion(input: { studentId: number; year: number; level: number }): Promise<ActionResponse<null>> {
  if (!(await access()).canPromote) return { success: false, error: NO_PROMOTE };
  const res = await callRpc<null>('dp_cancel_promotion', { p_student_id: input.studentId, p_year: input.year, p_level: input.level });
  if (res.success) revalidatePath('/dp');
  return res.success ? { success: true, data: null } : { success: false, error: res.error };
}

// --- 현황 ---

export async function getDpStatus(year: number): Promise<ActionResponse<DpStatusData>> {
  try {
    const supabase = await client();
    const [acc, students, teams, summary] = await Promise.all([
      access(), readStudents(supabase), readGroups(supabase, year, 'team'), callRpc<DpStatusData['summary']>('dp_summary', { p_year: year }),
    ]);
    if (!summary.success) return { success: false, error: summary.error };

    let promotions: DpStatusData['promotions'];
    if (!supabase) {
      promotions = dpMock.promotions.filter((p) => p.year === year);
    } else {
      const p = await supabase.from('dp_promotions').select('student_id, level').eq('year', year);
      if (p.error) return handleSupabaseError(p.error);
      promotions = p.data as DpStatusData['promotions'];
    }
    return {
      success: true,
      data: {
        ...acc,
        students,
        summary: (summary.data ?? []).map((s) => ({ student_id: s.student_id, accumulated: Number(s.accumulated), balance: Number(s.balance) })),
        promotions,
        teams: teams.groups,
        teamMembers: teams.members,
      },
    };
  } catch (err) {
    return handleSupabaseError(err);
  }
}

export async function getDpHistory(studentId: number, year: number): Promise<ActionResponse<DpHistoryEntry[]>> {
  try {
    if (isMock()) {
      const rows = dpMock.tx.filter((t) => t.student_id === studentId && t.year === year)
        .sort((a, b) => b.activity_date.localeCompare(a.activity_date) || b.id - a.id);
      return { success: true, data: rows.map((t) => ({ ...t, recorded_by_name: '김관리' })) };
    }
    const supabase = await createClient();
    const { data, error } = await supabase
      .from('dp_transactions')
      .select('id, activity_date, code, points, kind, reason, corrects_id, created_at, profiles(name)')
      .eq('student_id', studentId)
      .eq('year', year)
      .order('activity_date', { ascending: false })
      .order('id', { ascending: false });
    if (error) return handleSupabaseError(error);
    const rows = (data ?? []) as unknown as (Omit<DpHistoryEntry, 'recorded_by_name'> & { profiles: { name: string } | null })[];
    return { success: true, data: rows.map(({ profiles, ...row }) => ({ ...row, recorded_by_name: profiles?.name ?? '-' })) };
  } catch (err) {
    return handleSupabaseError(err);
  }
}

// --- 기준표 ---

export async function getDpRules(): Promise<ActionResponse<{ rules: DpRule[]; canEditRules: boolean }>> {
  try {
    const [acc, rules] = await Promise.all([access(), readRules(await client())]);
    return { success: true, data: { rules, canEditRules: acc.canEditRules } };
  } catch (err) {
    return handleSupabaseError(err);
  }
}

export async function updateDpRule(
  code: string,
  values: { label: string; min_points: number; max_points: number },
): Promise<ActionResponse<null>> {
  if (!(await access()).canEditRules) return { success: false, error: NO_RULES };
  const label = values.label.trim();
  const { min_points: min, max_points: max } = values;
  if (!label) return { success: false, error: '이름을 적어 주세요.' };
  if (!Number.isInteger(min) || !Number.isInteger(max) || min < 1 || max < min || max > 100) {
    return { success: false, error: '점수는 1~100 사이 정수이고, 최대가 최소보다 작을 수 없습니다.' };
  }
  try {
    if (isMock()) {
      const rule = dpMock.rules.find((r) => r.code === code);
      if (rule) Object.assign(rule, { label, min_points: min, max_points: max });
    } else {
      const supabase = await createClient();
      const { error } = await supabase
        .from('dp_rules')
        .update({ label, min_points: min, max_points: max, updated_at: new Date().toISOString() } as never)
        .eq('code', code);
      if (error) return handleSupabaseError(error);
    }
    revalidatePath('/dp');
    revalidatePath('/settings/dp-rules');
    return { success: true, data: null };
  } catch (err) {
    return handleSupabaseError(err);
  }
}
