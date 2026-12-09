'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { ACTIVE_DEPARTMENTS } from '@/lib/departments';
import {
  eventFromRow, eventKey, planEventToRow, validateEvent, validateWeekly, weeklyToEvent,
  type PlanEventInput, type WeeklyPlanInput,
} from '@/lib/annual-plan';
import { ActionResponse } from './types';
import { getCurrentProfile, isMasterAdmin } from './user';
import { handleSupabaseError } from './utils';

export interface AnnualPlanData {
  current: { weekly: WeeklyPlanInput[]; events: PlanEventInput[] };
  canManage: boolean;
}

export interface ApplyAnnualPlanInput {
  department: string;
  year: number;
  weekly: WeeklyPlanInput[];
  events: PlanEventInput[];
  /** 파일에 없어 지우기로 체크한 항목 */
  remove: { kind: 'weekly' | 'event'; key: string }[];
}

const NOT_MANAGER = '연간 교육계획은 관리자와 마스터 관리자만 등록할 수 있습니다.';

/** Supabase 설정이 없을 때만 쓰는 메모리 데이터 */
const mockPlans: Record<string, AnnualPlanData['current']> = {};

async function canManagePlan(): Promise<boolean> {
  if (await isMasterAdmin()) return true;
  const res = await getCurrentProfile();
  return !!res.success && res.data?.role === 'admin' && res.data?.status === 'approved';
}

const yearStart = (year: number) => `${year}-01-01T00:00:00+09:00`;
const shortTime = (time: string | null) => (time ? time.slice(0, 5) : null);

export async function getAnnualPlan(department: string, year: number): Promise<ActionResponse<AnnualPlanData>> {
  try {
    const canManage = await canManagePlan();
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
      return { success: true, data: { current: mockPlans[`${department}|${year}`] ?? { weekly: [], events: [] }, canManage } };
    }

    const supabase = await createClient();
    const [plans, events] = await Promise.all([
      supabase
        .from('weekly_plans')
        .select('plan_date, start_time, end_time, season, sermon_title, scripture, memory_verse, level, material, note')
        .eq('department', department)
        .gte('plan_date', `${year}-01-01`)
        .lte('plan_date', `${year}-12-31`)
        .order('plan_date'),
      supabase
        .from('events')
        .select('title, event_date, end_date, type, location')
        .eq('department', department)
        .eq('plan_kind', 'event')
        .gte('event_date', yearStart(year))
        .lt('event_date', yearStart(year + 1)),
    ]);
    if (plans.error) return handleSupabaseError(plans.error);
    if (events.error) return handleSupabaseError(events.error);

    const weekly = (plans.data as WeeklyPlanInput[]).map((p) => ({
      ...p, start_time: shortTime(p.start_time) as string, end_time: shortTime(p.end_time),
    }));
    return {
      success: true,
      data: { current: { weekly, events: (events.data as Parameters<typeof eventFromRow>[0][]).map(eventFromRow) }, canManage },
    };
  } catch (err) {
    return handleSupabaseError(err);
  }
}

function inputError({ department, year, weekly, events, remove }: ApplyAnnualPlanInput): string | null {
  if (!(ACTIVE_DEPARTMENTS as readonly string[]).includes(department)) return '알 수 없는 부서입니다.';
  for (const plan of weekly) {
    const problem = validateWeekly(plan, year);
    if (problem) return `주별 교육 ${plan.plan_date}: ${problem}`;
  }
  for (const event of events) {
    const problem = validateEvent(event, year);
    if (problem) return `행사 ${event.title}: ${problem}`;
  }
  if (new Set(weekly.map((w) => w.plan_date)).size !== weekly.length) return '같은 날짜의 주별 교육이 두 번 있습니다.';
  if (new Set(events.map(eventKey)).size !== events.length) return '같은 시작일과 행사명이 두 번 있습니다.';
  if (remove.some((r) => !r.key.startsWith(`${year}-`))) return `${year}년 항목만 지울 수 있습니다.`;
  return null;
}

/** 오류 안내용 행 번호는 저장하지 않습니다. */
function withoutRow<T extends { row?: number }>(item: T): Omit<T, 'row'> {
  const copy = { ...item };
  delete copy.row;
  return copy;
}

/** 모든 행을 다시 검사한 뒤 저장합니다. 다시 올려도 같은 계획을 찾아 고치므로 늘지 않습니다. */
export async function applyAnnualPlan(input: ApplyAnnualPlanInput): Promise<ActionResponse<{ saved: number; removed: number }>> {
  try {
    if (!(await canManagePlan())) return { success: false, error: NOT_MANAGER };
    const invalid = inputError(input);
    if (invalid) return { success: false, error: invalid };

    const { department, year, remove } = input;
    const weekly = input.weekly.map(withoutRow);
    const events = input.events.map(withoutRow);
    const removeWeekly = remove.filter((r) => r.kind === 'weekly').map((r) => r.key);
    const removeEvents = remove.filter((r) => r.kind === 'event').map((r) => r.key);
    const result = { saved: weekly.length + events.length, removed: remove.length };

    if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
      const key = `${department}|${year}`;
      const current = mockPlans[key] ?? { weekly: [], events: [] };
      const savedDates = new Set(weekly.map((w) => w.plan_date));
      const savedEvents = new Set(events.map(eventKey));
      mockPlans[key] = {
        weekly: current.weekly
          .filter((w) => !savedDates.has(w.plan_date) && !removeWeekly.includes(w.plan_date))
          .concat(weekly)
          .sort((a, b) => a.plan_date.localeCompare(b.plan_date)),
        events: current.events.filter((e) => !savedEvents.has(eventKey(e)) && !removeEvents.includes(eventKey(e))).concat(events),
      };
      revalidatePath('/schedule');
      return { success: true, data: result };
    }

    const supabase = await createClient();
    const updated_at = new Date().toISOString();
    const onConflict = 'department,plan_kind,plan_key';
    const steps = [
      weekly.length > 0 && (() => supabase.from('weekly_plans')
        .upsert(weekly.map((plan) => ({ ...plan, department, updated_at })) as never, { onConflict: 'department,plan_date' })),
      weekly.length > 0 && (() => supabase.from('events')
        .upsert(weekly.map((plan) => weeklyToEvent(plan, department)) as never, { onConflict })),
      events.length > 0 && (() => supabase.from('events')
        .upsert(events.map((event) => planEventToRow(event, department)) as never, { onConflict })),
      removeWeekly.length > 0 && (() => supabase.from('weekly_plans')
        .delete().eq('department', department).in('plan_date', removeWeekly)),
      // 출처(plan_kind)가 있는 일정만 지웁니다. 직접 등록한 일정은 plan_kind가 비어 있어 걸리지 않습니다.
      removeWeekly.length > 0 && (() => supabase.from('events')
        .delete().eq('department', department).eq('plan_kind', 'weekly').in('plan_key', removeWeekly)),
      removeEvents.length > 0 && (() => supabase.from('events')
        .delete().eq('department', department).eq('plan_kind', 'event').in('plan_key', removeEvents)),
    ];
    // 순서대로 실행합니다. 중간에 실패해도 같은 파일을 다시 올리면 이어서 맞춰집니다.
    for (const step of steps) {
      if (!step) continue;
      const { error } = await step();
      if (error) return handleSupabaseError(error);
    }

    revalidatePath('/schedule');
    revalidatePath('/dashboard');
    return { success: true, data: result };
  } catch (err) {
    return handleSupabaseError(err);
  }
}
