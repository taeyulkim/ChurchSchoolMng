import { describe, it, expect, vi, beforeEach } from 'vitest';
import { addWeeks, format, parseISO, startOfWeek, subWeeks, subDays } from 'date-fns';
import { getKstNow } from '@/lib/date-kst';
import {
  getDepartmentAttendanceRateTrend,
  getDepartmentTalentByCategory,
  getStudentAttendanceInsights,
  getNewStudentRetention,
  getTalentRanking,
} from '../analytics';

const rpc = vi.fn();
const eventsResult = vi.fn();
const counselingDisabled = vi.fn();

// events 조회: from('events').select().gte().neq().order()
const eventsQuery = {
  select: () => eventsQuery,
  gte: () => eventsQuery,
  neq: () => eventsQuery,
  order: () => Promise.resolve(eventsResult()),
};

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(() =>
    Promise.resolve({ rpc: (...args: unknown[]) => rpc(...args), from: () => eventsQuery })
  ),
}));
vi.mock('@/lib/feature-flags', () => ({
  isFeatureDisabled: (key: string) => (key === 'counseling' ? counselingDisabled() : false),
}));

/** 한국 시간 기준 i주 전 월요일 */
const monday = (weeksAgo: number) => format(startOfWeek(subWeeks(getKstNow(), weeksAgo), { weekStartsOn: 1 }), 'yyyy-MM-dd');
/** 함수 이름으로 rpc 응답을 나눠 줍니다 */
const rpcByName = (responses: Record<string, unknown[]>) =>
  rpc.mockImplementation((fn: string) => Promise.resolve({ data: responses[fn] ?? [], error: null }));

describe('analytics (DB 집계 함수 사용)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://localhost:54321';
    counselingDisabled.mockReturnValue(true);
    eventsResult.mockReturnValue({ data: [], error: null });
  });

  it('AN-01: 부서별 출석률은 DB 집계로 계산하고, 기록이 없는 주는 0이 아니라 null이다', async () => {
    rpcByName({
      analytics_attendance_weekly: [
        { department: '어린이부', week_start: monday(0), present: 12, total: 24 },
        { department: '어린이부', week_start: monday(2), present: 0, total: 20 },
      ],
    });

    const trends = await getDepartmentAttendanceRateTrend(8);

    // 평소 범위를 위해 화면의 8주보다 12주 앞(총 20주)부터 가져온다
    expect(rpc).toHaveBeenCalledWith('analytics_attendance_weekly', { p_start: monday(19) });
    const kids = trends.find((t) => t.department === '어린이부')!;
    expect(kids.points).toHaveLength(8);
    expect(kids.points[7]).toMatchObject({ value: 50, detail: '12/24명' });
    expect(kids.points[5].value).toBe(0); // 체크했는데 모두 결석 → 0%
    expect(kids.points[6].value).toBeNull(); // 체크 안 한 주 → null
    expect(trends.find((t) => t.department === '청소년부')!.points.every((p) => p.value === null)).toBe(true);
  });

  it('AN-02: 평소 범위 띠를 계산하고, 띠 아래로 떨어진 주를 표시한다', async () => {
    // 19주 전 ~ 1주 전: 매주 20명 중 16명(80%), 이번 주: 20명 중 8명(40%)
    const rows = Array.from({ length: 19 }, (_, i) => ({ department: '유치부', week_start: monday(i + 1), present: 16, total: 20 }));
    rows.push({ department: '유치부', week_start: monday(0), present: 8, total: 20 });
    rpcByName({ analytics_attendance_weekly: rows });

    const trend = (await getDepartmentAttendanceRateTrend(8)).find((t) => t.department === '유치부')!;

    expect(trend.baseline).toBe(78);
    expect(trend.points[6].flag).toBeNull();
    expect(trend.points[6].band!.low).toBeLessThan(80);
    expect(trend.points[7].flag).toBe('low');
  });

  it('AN-03: 교사 회의를 뺀 행사를 그 주에 표시하고, 부서가 없는 행사는 모든 부서에 붙인다', async () => {
    rpcByName({ analytics_attendance_weekly: [] });
    const thisWeekDay = format(addWeeks(parseISO(monday(0)), 0), 'yyyy-MM-dd');
    eventsResult.mockReturnValue({
      data: [
        { title: '성탄 발표회', event_date: `${thisWeekDay}T05:00:00Z`, type: 'special', department: null },
        { title: '어린이부 소풍', event_date: `${monday(1)}T05:00:00Z`, type: 'special', department: '어린이부' },
      ],
      error: null,
    });

    const trends = await getDepartmentAttendanceRateTrend(8);
    const kids = trends.find((t) => t.department === '어린이부')!;
    const teens = trends.find((t) => t.department === '청소년부')!;

    expect(kids.points[7].events).toEqual(['성탄 발표회']);
    expect(kids.points[6].events).toEqual(['어린이부 소풍']);
    expect(teens.points[7].events).toEqual(['성탄 발표회']);
    expect(teens.points[6].events).toEqual([]);
  });

  it('AN-04: 조회에 실패하면 가짜 0% 대신 기록 없음(null)으로 돌려준다', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'fail' } });
    const trends = await getDepartmentAttendanceRateTrend(8);
    expect(trends.flatMap((t) => t.points).every((p) => p.value === null)).toBe(true);
  });

  it('AN-05: 달란트를 항목별로 출석 1명당으로 나누고, 출석 인원이 없는 주는 null이다', async () => {
    rpcByName({
      analytics_talent_weekly_by_category: [
        { department: '유치부', week_start: monday(0), category: 'attendance', net_granted: 20 },
        { department: '유치부', week_start: monday(0), category: 'verse', net_granted: 5 },
        { department: '유치부', week_start: monday(1), category: 'verse', net_granted: 3 },
      ],
      analytics_talent_weekly: [
        { department: '유치부', week_start: monday(0), net_granted: 25, attendees: 10 },
        { department: '유치부', week_start: monday(1), net_granted: 3, attendees: 0 },
      ],
    });

    const result = await getDepartmentTalentByCategory(8);

    expect(rpc).toHaveBeenCalledWith('analytics_talent_weekly_by_category', { p_start: monday(7) });
    const dept = result.find((d) => d.department === '유치부')!;
    expect(dept.weeks[7].total).toBe(2.5);
    expect(dept.weeks[7].parts.find((p) => p.category === 'verse')!.value).toBe(0.5);
    expect(dept.weeks[6].total).toBeNull();
    expect(dept.averageTotal).toBe(2.5);
  });

  it('AN-06: 출석이 뜸해진 학생을 16주 기록으로 판단하고, 상담록이 꺼져 있으면 상담 정보는 비운다', async () => {
    const recent = [monday(3), monday(2), monday(1), monday(0)];
    const base = Array.from({ length: 12 }, (_, i) => monday(15 - i));
    rpcByName({
      analytics_student_attendance_weeks: [
        // 평소 개근, 최근 4주 중 3주 결석(연속 3주)
        { student_id: 1, name: '김하은', department: '어린이부', present_weeks: [...base, recent[0]], recorded_weeks: [...base, ...recent], last_counseling_date: monday(1) },
        // 최근 4주 중 1주 결석 → 제외
        { student_id: 2, name: '박준서', department: '어린이부', present_weeks: recent.slice(0, 3), recorded_weeks: recent, last_counseling_date: null },
      ],
    });

    const { absentees } = await getStudentAttendanceInsights();

    expect(rpc).toHaveBeenCalledWith('analytics_student_attendance_weeks', { p_start: monday(15) });
    expect(absentees).toHaveLength(1);
    expect(absentees[0]).toMatchObject({
      id: 1,
      name: '김하은',
      absentWeeks: 3,
      recordedWeeks: 4,
      streak: 3,
      baselineRate: 100,
      recentRate: 25,
      dropped: true,
      followUpLabel: null,
    });
  });

  it('AN-07: 상담록을 쓰면 최근 상담 날짜를 보여주고 상담 기록이 없는 학생을 위로 올린다', async () => {
    counselingDisabled.mockReturnValue(false);
    const recent = [monday(3), monday(2), monday(1), monday(0)];
    rpcByName({
      analytics_student_attendance_weeks: [
        { student_id: 1, name: '가상담함', department: '어린이부', present_weeks: [], recorded_weeks: recent, last_counseling_date: monday(1) },
        { student_id: 2, name: '나연락필요', department: '어린이부', present_weeks: [recent[0], recent[1]], recorded_weeks: recent, last_counseling_date: null },
      ],
    });

    const { absentees } = await getStudentAttendanceInsights();

    expect(absentees.map((s) => s.name)).toEqual(['나연락필요', '가상담함']);
    expect(absentees[1].followUpLabel).not.toBeNull();
  });

  it('AN-08: 같은 조회로 부서별 출석 유형(최근 8주 / 그 전 8주)을 함께 계산한다', async () => {
    const all = Array.from({ length: 16 }, (_, i) => monday(15 - i));
    rpcByName({
      analytics_student_attendance_weeks: [
        // 그 전 8주 개근 → 최근 8주 출석 없음
        { student_id: 1, name: '가', department: '청소년부', present_weeks: all.slice(0, 8), recorded_weeks: all, last_counseling_date: null },
        // 16주 개근
        { student_id: 2, name: '나', department: '청소년부', present_weeks: all, recorded_weeks: all, last_counseling_date: null },
      ],
    });

    const { segments } = await getStudentAttendanceInsights();
    const teens = segments.find((s) => s.department === '청소년부')!;

    expect(teens.current).toEqual({ steady: 1, irregular: 0, fading: 0, lost: 1 });
    expect(teens.previous).toEqual({ steady: 2, irregular: 0, fading: 0, lost: 0 });
  });

  it('AN-09: 새 친구 정착률은 최근 6개월 등록 학생으로 계산한다', async () => {
    const regWeek = monday(10);
    rpcByName({
      analytics_new_students: [
        { student_id: 1, department: '어린이부', registered_on: regWeek, present_weeks: [monday(8), monday(5)] },
      ],
    });

    const rows = await getNewStudentRetention();

    const call = rpc.mock.calls.find((c) => c[0] === 'analytics_new_students')!;
    expect(call[1].p_since).toMatch(/^\d{4}-\d{2}-01$/);
    expect(rows).toHaveLength(1);
    expect(rows[0].total).toBe(1);
    // 4주·8주는 판단 가능(출석함), 12주는 아직
    expect(rows[0].milestones.map((m) => [m.measured, m.retained])).toEqual([[1, 1], [1, 1], [0, 0]]);
  });

  it('AN-10: 달란트 순위는 최근 4주·올해 받은 달란트와 잔액을 함께 돌려준다', async () => {
    rpc.mockResolvedValue({
      data: [{ student_id: 1, name: '김하은', department: '어린이부', balance: 3, earned_recent: 9, earned_year: 80 }],
      error: null,
    });

    const list = await getTalentRanking();

    const now = getKstNow();
    expect(rpc).toHaveBeenCalledWith('analytics_talent_earned', {
      p_recent_start: format(subDays(now, 27), 'yyyy-MM-dd'),
      p_year_start: `${now.getFullYear()}-01-01`,
    });
    expect(list).toEqual([{ name: '김하은', department: '어린이부', balance: 3, earnedRecent: 9, earnedYear: 80 }]);
  });
});
