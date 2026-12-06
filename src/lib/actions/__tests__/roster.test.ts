import { describe, it, expect, vi, beforeEach } from 'vitest';
import { assignStudents, deleteClassGroup, getRoster, saveClassGroup } from '../roster';
import { getWorshipDuties, saveWorshipDuties } from '../worship-duty';
import type { DutyChange } from '@/lib/worship-duty';

const isMasterAdmin = vi.fn();
type Call = { table: string; method: string; args: unknown[] };
const calls: Call[] = [];
const results: Record<string, { data: unknown; error: unknown }> = {};

vi.mock('../user', () => ({ isMasterAdmin: () => isMasterAdmin() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    from: (table: string) => {
      const builder: Record<string, unknown> = {};
      for (const method of ['select', 'insert', 'update', 'upsert', 'delete', 'eq', 'in', 'gte', 'lte', 'order', 'single']) {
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
const newGroup = { department: '어린이부', year: 2027, kind: 'class' as const, name: '1반', teachers: [] };

beforeEach(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://localhost:54321';
  isMasterAdmin.mockResolvedValue(true);
  calls.length = 0;
  Object.keys(results).forEach((k) => delete results[k]);
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('반 편성 서버 동작', () => {
  it('RA-01: 마스터 관리자가 아니면 모든 저장을 거부하고 DB를 부르지 않는다', async () => {
    isMasterAdmin.mockResolvedValue(false);
    const responses = await Promise.all([
      saveClassGroup(newGroup), deleteClassGroup(1), assignStudents([1], { groupId: 1, year: 2027, kind: 'class' }),
      saveWorshipDuties('어린이부', [{ duty_date: '2027-01-03', role: 'prayer', value: null }]),
    ]);
    expect(responses.every((r) => !r.success && r.error)).toBe(true);
    expect(calls).toEqual([]);
  });

  it('RA-02: 보기는 누구나 되고 고칠 수 있는지 함께 알려주며 보호자 정보는 읽지 않는다', async () => {
    isMasterAdmin.mockResolvedValue(false);
    const res = await getRoster('어린이부', 2027);
    expect(res.success).toBe(true);
    expect(res.data?.canEdit).toBe(false);
    const columns = String(find('students', 'select')[0].args[0]);
    expect(columns).not.toMatch(/\*|parent|qr_token/);
  });

  it('RA-03: 배정은 학생·연도·종류 기준으로 덮어써 두 반에 남지 않는다', async () => {
    const res = await assignStudents([1, 2], { groupId: 10, year: 2027, kind: 'class' });
    expect(res.success).toBe(true);
    expect(find('class_group_members', 'upsert')[0].args).toEqual([
      [{ student_id: 1, year: 2027, kind: 'class', group_id: 10 }, { student_id: 2, year: 2027, kind: 'class', group_id: 10 }],
      { onConflict: 'student_id,year,kind' },
    ]);
  });

  it('RA-04: 배정 해제는 그 해 그 종류만 지운다', async () => {
    await assignStudents([1], { groupId: null, year: 2027, kind: 'team' });
    expect(find('class_group_members', 'delete')).toHaveLength(1);
    expect(find('class_group_members', 'eq').map((c) => c.args)).toEqual([['year', 2027], ['kind', 'team']]);
    expect(find('class_group_members', 'in')[0].args).toEqual(['student_id', [1]]);
  });

  it('RA-05: 이름은 앞뒤 공백을 없애고, 비었거나 겹치면 알기 쉽게 알려준다', async () => {
    expect((await saveClassGroup({ ...newGroup, name: '  ' })).error).toBe('반 이름을 입력하세요.');
    expect(calls).toEqual([]);
    results.class_groups = { data: null, error: { code: '23505', message: 'duplicate key' } };
    expect((await saveClassGroup({ ...newGroup, name: ' 1반 ' })).error).toBe('같은 이름의 반이 있습니다.');
    expect(find('class_groups', 'insert')[0].args[0]).toMatchObject({ name: '1반' });
  });

  it('RA-06: 하나라도 읽지 못하면 빈 명단 대신 실패를 돌려준다', async () => {
    results.class_group_members = { data: null, error: { code: '42P01', message: 'missing' } };
    expect((await getRoster('어린이부', 2027)).success).toBe(false);
  });
});

describe('예배위원 서버 동작', () => {
  it('WA-01: 작년 12월부터 읽어 날짜·순서별로 돌려준다', async () => {
    results.worship_duties = {
      data: [{ duty_date: '2027-01-03', role: 'prayer', profile_id: 'u1', student_id: null, name: '가' }], error: null,
    };
    const res = await getWorshipDuties('어린이부', 2027);
    expect(find('worship_duties', 'gte')[0].args).toEqual(['duty_date', '2026-12-01']);
    expect(find('worship_duties', 'lte')[0].args).toEqual(['duty_date', '2027-12-31']);
    expect(res.data?.duties).toEqual({ '2027-01-03|prayer': { profile_id: 'u1', student_id: null, name: '가' } });
  });

  it('WA-02: 채운 칸은 덮어쓰고 비운 칸은 지운다', async () => {
    const res = await saveWorshipDuties('어린이부', [
      { duty_date: '2027-01-03', role: 'sermon', value: { profile_id: null, student_id: null, name: ' 강사 ' } },
      { duty_date: '2027-01-10', role: 'prayer', value: null },
    ]);
    expect(res).toMatchObject({ success: true, data: 2 });
    const [rows, options] = find('worship_duties', 'upsert')[0].args as [Record<string, unknown>[], unknown];
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ department: '어린이부', duty_date: '2027-01-03', role: 'sermon', name: '강사' });
    expect(options).toEqual({ onConflict: 'department,duty_date,role' });
    expect(find('worship_duties', 'eq').map((c) => c.args)).toEqual([
      ['department', '어린이부'], ['duty_date', '2027-01-10'], ['role', 'prayer'],
    ]);
  });

  it('WA-03: 주일이 아닌 날짜, 모르는 순서, 빈 이름은 저장하지 않는다', async () => {
    const value = { profile_id: null, student_id: null, name: '가' };
    const bad = [
      { duty_date: '2027-01-04', role: 'prayer', value }, { duty_date: 'x', role: 'prayer', value },
      { duty_date: '2027-01-03', role: 'dance', value }, { duty_date: '2027-01-03', role: 'prayer', value: { ...value, name: ' ' } },
    ] as DutyChange[];
    for (const change of bad) expect((await saveWorshipDuties('어린이부', [change])).success).toBe(false);
    expect(calls).toEqual([]);
  });

  it('WA-04: 바뀐 칸이 없으면 DB를 부르지 않고 0건으로 끝난다', async () => {
    expect(await saveWorshipDuties('어린이부', [])).toEqual({ success: true, data: 0 });
    expect(calls).toEqual([]);
  });
});
