import { describe, it, expect, vi, beforeEach } from 'vitest';
import { format, startOfWeek, subWeeks, subDays } from 'date-fns';
import { getKstNow } from '@/lib/date-kst';
import {
  getDepartmentAttendanceRateTrend,
  getDepartmentTalentPerAttendeeTrend,
  getFrequentAbsentees,
  getTalentRanking,
} from '../analytics';

const rpc = vi.fn();
const counselingDisabled = vi.fn();

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(() => Promise.resolve({ rpc: (...args: unknown[]) => rpc(...args) })),
}));
vi.mock('@/lib/feature-flags', () => ({
  isFeatureDisabled: (key: string) => (key === 'counseling' ? counselingDisabled() : false),
}));

/** 한국 시간 기준 i주 전 월요일 */
const monday = (weeksAgo: number) => format(startOfWeek(subWeeks(getKstNow(), weeksAgo), { weekStartsOn: 1 }), 'yyyy-MM-dd');

describe('analytics (DB 집계 함수 사용)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://localhost:54321';
    counselingDisabled.mockReturnValue(true);
  });

  it('AN-01: 부서별 출석률은 DB 집계 결과로 계산하고, 기록이 없는 주는 0이 아니라 null이다', async () => {
    rpc.mockResolvedValue({
      data: [
        { department: '어린이부', week_start: monday(0), present: 12, total: 24 },
        { department: '어린이부', week_start: monday(2), present: 0, total: 20 },
      ],
      error: null,
    });

    const trends = await getDepartmentAttendanceRateTrend(8);

    expect(rpc).toHaveBeenCalledWith('analytics_attendance_weekly', { p_start: monday(7) });
    const kids = trends.find((t) => t.department === '어린이부')!;
    expect(kids.points).toHaveLength(8);
    expect(kids.points[7].value).toBe(50);
    expect(kids.points[5].value).toBe(0); // 체크했는데 모두 결석 → 0%
    expect(kids.points[6].value).toBeNull(); // 체크 안 한 주 → null
    expect(trends.find((t) => t.department === '청소년부')!.points.every((p) => p.value === null)).toBe(true);
  });

  it('AN-02: 1인당 달란트는 정정분이 빠진 순 부여량으로 계산하고, 출석 인원이 없으면 null이다', async () => {
    rpc.mockResolvedValue({
      data: [
        { department: '유치부', week_start: monday(0), net_granted: 25, attendees: 10 },
        { department: '유치부', week_start: monday(1), net_granted: 6, attendees: 0 },
      ],
      error: null,
    });

    const trends = await getDepartmentTalentPerAttendeeTrend(8);

    expect(rpc).toHaveBeenCalledWith('analytics_talent_weekly', { p_start: monday(7) });
    const points = trends.find((t) => t.department === '유치부')!.points;
    expect(points[7].value).toBe(2.5);
    expect(points[6].value).toBeNull();
  });

  it('AN-03: 조회에 실패하면 가짜 0% 대신 기록 없음(null)으로 돌려준다', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'fail' } });
    const trends = await getDepartmentAttendanceRateTrend(8);
    expect(trends.flatMap((t) => t.points).every((p) => p.value === null)).toBe(true);
  });

  it('AN-04: 출석이 뜸해진 학생을 16주 기록으로 판단하고, 상담록이 꺼져 있으면 상담 정보는 비운다', async () => {
    const recent = [monday(3), monday(2), monday(1), monday(0)];
    const base = Array.from({ length: 12 }, (_, i) => monday(15 - i));
    rpc.mockResolvedValue({
      data: [
        // 평소 개근, 최근 4주 중 3주 결석(연속 3주)
        { student_id: 1, name: '김하은', department: '어린이부', present_weeks: [...base, recent[0]], recorded_weeks: [...base, ...recent], last_counseling_date: monday(1) },
        // 최근 4주 중 1주 결석 → 제외
        { student_id: 2, name: '박준서', department: '어린이부', present_weeks: recent.slice(0, 3), recorded_weeks: recent, last_counseling_date: null },
      ],
      error: null,
    });

    const list = await getFrequentAbsentees();

    expect(rpc).toHaveBeenCalledWith('analytics_student_attendance_weeks', { p_start: monday(15) });
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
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

  it('AN-05: 상담록을 쓰면 최근 상담 날짜를 보여주고 상담 기록이 없는 학생을 위로 올린다', async () => {
    counselingDisabled.mockReturnValue(false);
    const recent = [monday(3), monday(2), monday(1), monday(0)];
    rpc.mockResolvedValue({
      data: [
        { student_id: 1, name: '가상담함', department: '어린이부', present_weeks: [], recorded_weeks: recent, last_counseling_date: monday(1) },
        { student_id: 2, name: '나연락필요', department: '어린이부', present_weeks: [recent[0], recent[1]], recorded_weeks: recent, last_counseling_date: null },
      ],
      error: null,
    });

    const list = await getFrequentAbsentees();

    expect(list.map((s) => s.name)).toEqual(['나연락필요', '가상담함']);
    expect(list[1].followUpLabel).not.toBeNull();
  });

  it('AN-06: 달란트 순위는 최근 4주·올해 받은 달란트와 잔액을 함께 돌려준다', async () => {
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
