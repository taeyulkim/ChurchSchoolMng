import { describe, it, expect } from 'vitest';
import {
  DEFAULT_DP_RULES,
  DP_MISSIONS,
  buildWeekGrid,
  levelForDate,
  missionPoints,
  promotionState,
  shiftDays,
  sundayOnOrBefore,
  summarizeDp,
  teamTotals,
  weekEntries,
  weekTotal,
} from '../dp';

const student = (id: number, name: string) => ({ id, name });

describe('디사이플 포인트 계산', () => {
  it('DP-01: 누적은 시장에서 써도 줄지 않고, 잔액은 줄어든다. 해마다 따로 센다', () => {
    const rows = [
      { student_id: 1, year: 2027, points: 2, kind: 'grant' as const },
      { student_id: 1, year: 2027, points: 25, kind: 'grant' as const },
      { student_id: 1, year: 2027, points: -2, kind: 'correct' as const },
      { student_id: 1, year: 2027, points: -10, kind: 'use' as const },
      { student_id: 1, year: 2026, points: 99, kind: 'grant' as const },
      { student_id: 2, year: 2027, points: -3, kind: 'correct' as const },
    ];
    const sum = summarizeDp(rows, 2027);
    expect(sum.get(1)).toEqual({ accumulated: 25, balance: 15 });
    expect(sum.get(2)).toEqual({ accumulated: -3, balance: -3 });
    expect(sum.get(3)).toBeUndefined();
  });

  it('DP-02: 저장한 적 없는 학생은 출석부의 출석만 미리 체크된다', () => {
    const grid = buildWeekGrid({
      students: [student(1, '가'), student(2, '나'), student(3, '다')],
      saved: [{ student_id: 2, code: 'verse', points: 4 }],
      presentIds: new Set([1, 2]),
      rules: DEFAULT_DP_RULES,
    });
    expect(grid[0].values).toEqual({ attendance: 2, early: 0, bible: 0, note: 0, verse: 0 });
    expect(grid[0].prefilled).toBe(true);
    // 이미 저장한 학생은 저장한 값 그대로(출석부와 달라도)
    expect(grid[1].values).toEqual({ attendance: 0, early: 0, bible: 0, note: 0, verse: 4 });
    expect(grid[1].prefilled).toBe(false);
    expect(grid[2].values.attendance).toBe(0);
    expect(weekTotal(grid[1].values)).toBe(4);
  });

  it('DP-03: 저장할 때는 지금 저장된 값과 다른 칸만 보낸다(체크 해제는 0)', () => {
    const saved = [
      { student_id: 1, code: 'attendance' as const, points: 2 },
      { student_id: 1, code: 'verse' as const, points: 4 },
    ];
    const rows = [
      { student: student(1, '가'), prefilled: false, values: { attendance: 0, early: 2, bible: 0, note: 0, verse: 4 } },
      { student: student(2, '나'), prefilled: true, values: { attendance: 2, early: 0, bible: 0, note: 0, verse: 0 } },
    ];
    expect(weekEntries(rows, saved)).toEqual([
      { student_id: 1, code: 'attendance', points: 0 },
      { student_id: 1, code: 'early', points: 2 },
      { student_id: 2, code: 'attendance', points: 2 },
    ]);
  });

  it('DP-04: 미션을 2개 이상 마치면 승급 대상, 승급하면 끝', () => {
    const missions = [
      { student_id: 1, level: 1, mission: 'A' as const },
      { student_id: 1, level: 1, mission: 'C' as const },
      { student_id: 2, level: 1, mission: 'A' as const },
      { student_id: 2, level: 2, mission: 'A' as const },
    ];
    expect(promotionState(missions, [], 1, 1)).toEqual({ done: 2, status: 'eligible' });
    expect(promotionState(missions, [], 2, 1)).toEqual({ done: 1, status: 'not_yet' });
    expect(promotionState(missions, [{ student_id: 1, level: 1 }], 1, 1)).toEqual({ done: 2, status: 'promoted' });
  });

  it('DP-05: 분기에 맞는 레벨과 미션 점수(챌린저 +5)', () => {
    expect([levelForDate('2027-03-28'), levelForDate('2027-04-04'), levelForDate('2027-09-30'), levelForDate('2027-12-26')]).toEqual([1, 2, 3, 4]);
    expect(DP_MISSIONS).toHaveLength(12);
    expect(missionPoints(1, 'A')).toBe(20);
    expect(missionPoints(3, 'A')).toBe(25);
    expect(missionPoints(4, 'C')).toBe(15);
    expect([sundayOnOrBefore('2027-01-03'), sundayOnOrBefore('2027-01-09'), shiftDays('2026-12-27', 7)]).toEqual(['2027-01-03', '2027-01-03', '2027-01-03']);
  });

  it('DP-06: 모둠별 누적 합계는 큰 순서, 모둠이 없는 학생은 빠진다', () => {
    const summary = new Map([[1, { accumulated: 10, balance: 0 }], [2, { accumulated: 7, balance: 7 }], [3, { accumulated: 30, balance: 30 }]]);
    const totals = teamTotals(
      [{ id: 10, name: '사랑' }, { id: 11, name: '믿음' }, { id: 12, name: '소망' }],
      [{ student_id: 1, group_id: 10 }, { student_id: 2, group_id: 10 }, { student_id: 3, group_id: 11 }],
      summary,
    );
    expect(totals).toEqual([
      { id: 11, name: '믿음', total: 30, members: 1 },
      { id: 10, name: '사랑', total: 17, members: 2 },
      { id: 12, name: '소망', total: 0, members: 0 },
    ]);
  });
});
