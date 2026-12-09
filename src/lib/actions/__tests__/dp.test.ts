import { describe, it, expect, vi, beforeEach } from 'vitest';
import { completeMission, getDpStatus, getDpWeek, grantDp, promote, saveDpWeek, updateDpRule, spendDp } from '../dp';

const isMasterAdmin = vi.fn();
const getCurrentProfile = vi.fn();
const rpc = vi.fn();
type Call = { table: string; method: string; args: unknown[] };
const calls: Call[] = [];
const results: Record<string, { data: unknown; error: unknown }> = {};

vi.mock('../user', () => ({ isMasterAdmin: () => isMasterAdmin(), getCurrentProfile: () => getCurrentProfile() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    rpc: (...args: unknown[]) => rpc(...args),
    from: (table: string) => {
      const builder: Record<string, unknown> = {};
      for (const method of ['select', 'update', 'eq', 'in', 'gte', 'lte', 'order']) {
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

const teacher = (extra = {}) => ({ success: true, data: { role: 'teacher', status: 'approved', department: '어린이부', permissions: { talent: true }, ...extra } });

beforeEach(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://localhost:54321';
  isMasterAdmin.mockResolvedValue(false);
  getCurrentProfile.mockResolvedValue(teacher());
  rpc.mockResolvedValue({ data: 1, error: null });
  calls.length = 0;
  Object.keys(results).forEach((k) => delete results[k]);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('DP 서버 동작', () => {
  it('PD-01: 달란트 권한이 없거나 다른 부서 교사면 저장을 거부하고 DB를 부르지 않는다', async () => {
    for (const profile of [teacher({ permissions: { talent: false } }), teacher({ department: '유치부' }), teacher({ status: 'pending' })]) {
      getCurrentProfile.mockResolvedValue(profile);
      expect((await saveDpWeek('2027-01-03', [{ student_id: 1, code: 'attendance', points: 2 }])).success).toBe(false);
      expect((await grantDp({ studentIds: [1], date: '2027-01-03', code: 'quiz', points: 2, reason: '' })).success).toBe(false);
      expect((await spendDp({ studentId: 1, date: '2027-06-27', points: 3, reason: '문구' })).success).toBe(false);
    }
    expect(rpc).not.toHaveBeenCalled();
  });

  it('PD-02: 주일 입력 저장은 DB 함수에 날짜와 바뀐 칸만 넘긴다', async () => {
    const res = await saveDpWeek('2027-01-03', [{ student_id: 1, code: 'verse', points: 4 }]);
    expect(res).toEqual({ success: true, data: { written: 1 } });
    expect(rpc).toHaveBeenCalledWith('dp_save_week', { p_date: '2027-01-03', p_entries: [{ student_id: 1, code: 'verse', points: 4 }] });
  });

  it('PD-03: DB가 거절한 이유(잔액 부족 등)를 그대로 보여 준다', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: '23514', message: '잔액이 부족합니다. (잔액 4 DP)' } });
    const res = await spendDp({ studentId: 1, date: '2027-06-27', points: 8, reason: '문구' });
    expect(res).toEqual({ success: false, error: '잔액이 부족합니다. (잔액 4 DP)' });
  });

  it('PD-04: 승급은 관리자만, 미션 완료는 DP 권한이면 된다', async () => {
    expect((await promote({ studentId: 1, year: 2027, level: 1, date: '2027-03-28' })).success).toBe(false);
    await completeMission({ studentId: 1, year: 2027, level: 1, mission: 'A', track: 'challenger', points: 20, date: '2027-02-28' });
    expect(rpc).toHaveBeenCalledWith('dp_complete_mission', {
      p_student_id: 1, p_year: 2027, p_level: 1, p_mission: 'A', p_track: 'challenger', p_points: 20, p_date: '2027-02-28',
    });
    getCurrentProfile.mockResolvedValue(teacher({ role: 'admin', department: '유치부' }));
    expect((await promote({ studentId: 1, year: 2027, level: 1, date: '2027-03-28' })).success).toBe(true);
  });

  it('PD-05: 주일 화면은 분반 학생, 출석, 저장된 합을 돌려준다', async () => {
    results.students = { data: [{ id: 1, name: '가' }, { id: 2, name: '나' }, { id: 3, name: '다' }], error: null };
    results.class_groups = { data: [{ id: 10, name: '1반', sort_order: 1 }], error: null };
    results.class_group_members = { data: [{ student_id: 1, group_id: 10 }, { student_id: 2, group_id: 10 }], error: null };
    results.attendance = { data: [{ student_id: 2, is_present: true }], error: null };
    results.dp_transactions = { data: [
      { student_id: 1, code: 'verse', points: 4 }, { student_id: 1, code: 'verse', points: -1 }, { student_id: 1, code: 'bible', points: 2 },
      { student_id: 1, code: 'bible', points: -2 },
    ], error: null };
    const res = await getDpWeek('2027-01-03', 10);
    expect(res.data?.students.map((s) => s.name)).toEqual(['가', '나']);
    expect(res.data?.presentIds).toEqual([2]);
    expect(res.data?.saved).toEqual([{ student_id: 1, code: 'verse', points: 3 }, { student_id: 1, code: 'bible', points: 0 }]);
    expect(res.data?.canWrite).toBe(true);
    expect(find('dp_transactions', 'eq')).toContainEqual({ table: 'dp_transactions', method: 'eq', args: ['activity_date', '2027-01-03'] });
  });

  it('PD-06: 현황은 DB 합계 함수를 쓰고, 기준표 수정은 마스터만', async () => {
    rpc.mockResolvedValue({ data: [{ student_id: 1, accumulated: 30, balance: 20 }], error: null });
    const res = await getDpStatus(2027);
    expect(rpc).toHaveBeenCalledWith('dp_summary', { p_year: 2027 });
    expect(res.data?.summary).toEqual([{ student_id: 1, accumulated: 30, balance: 20 }]);
    expect((await updateDpRule('verse', { label: '암송', min_points: 3, max_points: 6 })).success).toBe(false);
    expect(find('dp_rules', 'update')).toEqual([]);
  });
});

function find(table: string, method: string) {
  return calls.filter((c) => c.table === table && c.method === method);
}
