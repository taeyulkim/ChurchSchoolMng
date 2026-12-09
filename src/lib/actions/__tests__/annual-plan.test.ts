import { describe, it, expect, vi, beforeEach } from 'vitest';
import { applyAnnualPlan, getAnnualPlan } from '../annual-plan';
import type { PlanEventInput, WeeklyPlanInput } from '@/lib/annual-plan';

const isMasterAdmin = vi.fn();
const getCurrentProfile = vi.fn();
type Call = { table: string; method: string; args: unknown[] };
const calls: Call[] = [];
const results: Record<string, { data: unknown; error: unknown }> = {};

vi.mock('../user', () => ({ isMasterAdmin: () => isMasterAdmin(), getCurrentProfile: () => getCurrentProfile() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    from: (table: string) => {
      const builder: Record<string, unknown> = {};
      for (const method of ['select', 'upsert', 'delete', 'eq', 'in', 'gte', 'lt', 'lte', 'order']) {
        builder[method] = (...args: unknown[]) => {
          calls.push({ table, method, args });
          return builder;
        };
      }
      builder.then = (resolve: (v: unknown) => unknown) => resolve(results[table] ?? { data: [], error: null });
      return builder;
    },
  })),
}));

const find = (table: string, method: string) => calls.filter((c) => c.table === table && c.method === method);
const weekly = (date: string, title: string): WeeklyPlanInput => ({
  row: 2, plan_date: date, start_time: '11:00', end_time: '12:30', season: null, sermon_title: title,
  scripture: null, memory_verse: null, level: null, material: '자료.pptx', note: '메모',
});
const planEvent = (start: string, title: string): PlanEventInput => ({
  row: 2, start_date: start, end_date: null, start_time: null, end_time: null, title, type: 'special', location: '본당',
});
const input = (extra = {}) => ({
  department: '어린이부', year: 2027, weekly: [weekly('2027-01-03', '첫 설교')], events: [planEvent('2027-02-20', '성경학교')],
  remove: [], ...extra,
});

beforeEach(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://localhost:54321';
  isMasterAdmin.mockResolvedValue(false);
  getCurrentProfile.mockResolvedValue({ success: true, data: { role: 'admin', status: 'approved' } });
  calls.length = 0;
  Object.keys(results).forEach((k) => delete results[k]);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('연간 교육계획 서버 동작', () => {
  it('PA-01: 관리자나 마스터가 아니면 등록을 거부하고 DB를 부르지 않는다', async () => {
    for (const profile of [{ role: 'teacher', status: 'approved' }, { role: 'admin', status: 'pending' }]) {
      getCurrentProfile.mockResolvedValue({ success: true, data: profile });
      const res = await applyAnnualPlan(input());
      expect(res.success).toBe(false);
    }
    expect(calls).toEqual([]);
  });

  it('PA-02: 잘못된 행이 하나라도 있으면 아무것도 저장하지 않는다', async () => {
    const res = await applyAnnualPlan(input({ weekly: [weekly('2027-01-03', '좋음'), weekly('2027-01-04', '월요일')] }));
    expect(res).toMatchObject({ success: false, error: expect.stringContaining('주일이 아닙니다') });
    expect(calls).toEqual([]);
  });

  it('PA-03: 주별 계획과 예배 일정, 행사를 출처 기준으로 덮어쓰고 예배 일정에는 장소·자료·비고를 넣지 않는다', async () => {
    const res = await applyAnnualPlan(input());
    expect(res).toEqual({ success: true, data: { saved: 2, removed: 0 } });

    const [plans, planOptions] = find('weekly_plans', 'upsert')[0].args as [Record<string, unknown>[], unknown];
    expect(plans[0]).toMatchObject({ department: '어린이부', plan_date: '2027-01-03', material: '자료.pptx', note: '메모' });
    expect(plans[0]).not.toHaveProperty('row');
    expect(planOptions).toEqual({ onConflict: 'department,plan_date' });

    const [worship, events] = find('events', 'upsert').map((c) => c.args);
    expect(worship[1]).toEqual({ onConflict: 'department,plan_kind,plan_key' });
    expect((worship[0] as Record<string, unknown>[])[0]).toEqual({
      title: '주일예배: 첫 설교', event_date: '2027-01-03T11:00:00+09:00', end_date: '2027-01-03T12:30:00+09:00',
      type: 'worship', department: '어린이부', plan_kind: 'weekly', plan_key: '2027-01-03',
    });
    expect((events[0] as Record<string, unknown>[])[0]).toMatchObject({ plan_kind: 'event', plan_key: '2027-02-20|성경학교', location: '본당' });
  });

  it('PA-04: 체크한 항목만, 업로드로 만든 일정에서만 지운다', async () => {
    const res = await applyAnnualPlan(input({
      weekly: [], events: [],
      remove: [{ kind: 'weekly', key: '2027-01-10' }, { kind: 'event', key: '2027-03-01|봄 소풍' }],
    }));
    expect(res).toEqual({ success: true, data: { saved: 0, removed: 2 } });
    expect(find('weekly_plans', 'in')[0].args).toEqual(['plan_date', ['2027-01-10']]);
    const eventFilters = find('events', 'eq').map((c) => c.args);
    expect(eventFilters).toEqual([
      ['department', '어린이부'], ['plan_kind', 'weekly'], ['department', '어린이부'], ['plan_kind', 'event'],
    ]);
    expect(find('events', 'in').map((c) => c.args)).toEqual([['plan_key', ['2027-01-10']], ['plan_key', ['2027-03-01|봄 소풍']]]);
  });

  it('PA-05: 다른 해의 항목은 지우지 않는다', async () => {
    const res = await applyAnnualPlan(input({ weekly: [], events: [], remove: [{ kind: 'weekly', key: '2026-12-27' }] }));
    expect(res.success).toBe(false);
    expect(calls).toEqual([]);
  });

  it('PA-06: 저장된 계획을 한국 시간 기준 그 해 범위로 읽어 엑셀 행 모양으로 돌려준다', async () => {
    results.weekly_plans = { data: [{ ...weekly('2027-01-03', '첫 설교'), row: undefined, start_time: '11:00:00', end_time: null }], error: null };
    results.events = { data: [{ title: '성경학교', event_date: '2027-02-19T15:00:00+00:00', end_date: null, type: 'special', location: null }], error: null };
    const res = await getAnnualPlan('어린이부', 2027);
    expect(find('events', 'gte')[0].args).toEqual(['event_date', '2027-01-01T00:00:00+09:00']);
    expect(find('events', 'lt')[0].args).toEqual(['event_date', '2028-01-01T00:00:00+09:00']);
    expect(find('events', 'eq').map((c) => c.args)).toContainEqual(['plan_kind', 'event']);
    expect(res.data?.canManage).toBe(true);
    expect(res.data?.current.weekly[0]).toMatchObject({ plan_date: '2027-01-03', start_time: '11:00', end_time: null });
    expect(res.data?.current.events[0]).toMatchObject({ start_date: '2027-02-20', start_time: null, title: '성경학교' });
  });
});
