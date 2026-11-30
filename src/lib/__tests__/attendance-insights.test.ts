import { describe, it, expect } from 'vitest';
import { addDays, addWeeks, format, parseISO } from 'date-fns';
import {
  computeAttendanceBand,
  classifyAttendance,
  summarizeSegments,
  retentionAt,
  computeRetention,
} from '../attendance-insights';

const week = (i: number) => format(addWeeks(parseISO('2026-06-01'), i), 'yyyy-MM-dd');
const WEEKS16 = Array.from({ length: 16 }, (_, i) => week(i));

describe('computeAttendanceBand (평소 범위)', () => {
  it('AI-01: 평소 출석률을 기간 전체로 합쳐 계산하고, 그 주 인원에 맞춘 범위를 만든다', () => {
    const counts = Array.from({ length: 12 }, () => ({ present: 15, total: 20 }));
    const { baseline, weeks } = computeAttendanceBand(counts, 4);

    expect(baseline).toBe(75);
    expect(weeks).toHaveLength(4);
    // 20명이면 2 × √(0.75×0.25/20) ≈ 19%p
    expect(weeks[0].band).toEqual({ low: 56, high: 94 });
    expect(weeks[0].flag).toBeNull();
    expect(weeks[0].detail).toBe('15/20명');
  });

  it('AI-02: 인원이 적을수록 범위가 넓고, 범위 아래로 떨어진 주만 low로 표시한다', () => {
    const counts = [
      ...Array.from({ length: 8 }, () => ({ present: 8, total: 10 })),
      { present: 6, total: 10 }, // 60% - 10명 기준으로는 우연한 흔들림
      { present: 3, total: 10 }, // 30% - 평소보다 낮음
    ];
    const { weeks } = computeAttendanceBand(counts, 2);
    expect(weeks[0].flag).toBeNull();
    expect(weeks[1].flag).toBe('low');
    expect(weeks[1].band!.high - weeks[1].band!.low).toBeGreaterThan(40);
  });

  it('AI-03: 기록이 4주 미만이면 범위를 만들지 않고, 기록 없는 주는 null이다', () => {
    const { baseline, weeks } = computeAttendanceBand([null, { present: 5, total: 10 }, null, { present: 6, total: 10 }], 4);
    expect(baseline).toBeNull();
    expect(weeks[0]).toEqual({ value: null, detail: null, band: null, flag: null });
    expect(weeks[1]).toMatchObject({ value: 50, band: null, flag: null });
  });
});

describe('출석 유형', () => {
  const win = WEEKS16.slice(-8);
  it('AI-04: 75% 이상 꾸준, 40% 이상 간헐, 그 아래 뜸해짐, 0이면 장기결석, 기록 2주 미만은 분류하지 않는다', () => {
    const rec = new Set(win);
    expect(classifyAttendance(new Set(win.slice(0, 6)), rec, win)).toBe('steady');
    expect(classifyAttendance(new Set(win.slice(0, 4)), rec, win)).toBe('irregular');
    expect(classifyAttendance(new Set(win.slice(0, 2)), rec, win)).toBe('fading');
    expect(classifyAttendance(new Set(), rec, win)).toBe('lost');
    expect(classifyAttendance(new Set([win[0]]), new Set([win[0]]), win)).toBeNull();
  });

  it('AI-05: 부서별로 최근 8주와 그 전 8주 유형 수를 센다', () => {
    const result = summarizeSegments(
      [
        { department: '유치부', presentWeeks: WEEKS16, recordedWeeks: WEEKS16 },
        { department: '유치부', presentWeeks: WEEKS16.slice(0, 8), recordedWeeks: WEEKS16 },
        { department: '유치부', presentWeeks: [], recordedWeeks: [WEEKS16[15]] },
        { department: '청년부', presentWeeks: WEEKS16, recordedWeeks: WEEKS16 }, // 보이지 않는 부서는 무시
      ],
      WEEKS16,
      ['유치부', '어린이부']
    );
    expect(result.map((r) => r.department)).toEqual(['유치부', '어린이부']);
    expect(result[0].current).toEqual({ steady: 1, irregular: 0, fading: 0, lost: 1 });
    expect(result[0].previous).toEqual({ steady: 2, irregular: 0, fading: 0, lost: 0 });
    expect(result[0].unclassified).toBe(1);
  });
});

describe('새 친구 정착률', () => {
  const current = week(20);

  it('AI-06: N주째 정착 = 등록 후 N-3~N주째에 한 번 이상 출석, 그 기간이 다 지나야 판단한다', () => {
    // 수요일 등록 → 등록 주는 week(0)
    const s = { department: '유치부', registeredOn: format(addDays(parseISO(week(0)), 2), 'yyyy-MM-dd'), presentWeeks: [week(3)] };
    expect(retentionAt(s, 4, current)).toBe(true); // week 1~4 중 week 3 출석
    expect(retentionAt(s, 8, current)).toBe(false); // week 5~8 출석 없음
    expect(retentionAt(s, 4, week(4))).toBeNull(); // week 4가 아직 이번 주
  });

  it('AI-07: 등록 월별로 묶어 최근 월부터 보여주고, 여러 달이면 전체 행을 붙인다', () => {
    const rows = computeRetention(
      [
        { department: '유치부', registeredOn: '2026-06-03', presentWeeks: [week(1)] },
        { department: '유치부', registeredOn: '2026-06-10', presentWeeks: [] },
        { department: '유치부', registeredOn: '2026-07-01', presentWeeks: [week(6)] },
      ],
      current,
      2026
    );
    expect(rows.map((r) => r.label)).toEqual(['7월', '6월', '전체']);
    expect(rows[1].milestones[0]).toEqual({ weeks: 4, measured: 2, retained: 1 });
    expect(rows[2].total).toBe(3);
  });

  it('AI-08: 다른 해의 등록 월은 연도를 붙인다', () => {
    const rows = computeRetention([{ department: '유치부', registeredOn: '2025-12-03', presentWeeks: [] }], current, 2026);
    expect(rows).toHaveLength(1);
    expect(rows[0].label).toBe('25년 12월');
  });
});
