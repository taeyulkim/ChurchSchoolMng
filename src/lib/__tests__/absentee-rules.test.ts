import { describe, it, expect } from 'vitest';
import { addDays, format, parseISO } from 'date-fns';
import { assessAbsence, compareAbsentees, shortDateLabel, type StudentWeeks } from '../absentee-rules';

// 16주(월요일) - 앞 12주는 평소, 뒤 4주는 최근
const WEEKS = Array.from({ length: 16 }, (_, i) => format(addDays(parseISO('2026-08-17'), i * 7), 'yyyy-MM-dd'));
const BASE = WEEKS.slice(0, 12);
const RECENT = WEEKS.slice(12);

function student(present: string[], recorded: string[], lastCounselingDate: string | null = null): StudentWeeks {
  return { presentWeeks: present, recordedWeeks: recorded, lastCounselingDate };
}

describe('assessAbsence', () => {
  it('AR-01: 최근 4주 중 2주 결석이면 목록에 올린다', () => {
    const a = assessAbsence(student([RECENT[0], RECENT[1]], RECENT), WEEKS);
    expect(a.recentRecorded).toBe(4);
    expect(a.recentAbsent).toBe(2);
    expect(a.streak).toBe(2);
    expect(a.include).toBe(true);
  });

  it('AR-02: 출석 체크 기록이 없는 주는 결석으로 세지 않고, 연속 결석도 건너뛰고 센다', () => {
    // 기록: R0 결석, R1 기록 없음, R2 결석, R3 결석 → 연속 3주
    const a = assessAbsence(student([], [RECENT[0], RECENT[2], RECENT[3]]), WEEKS);
    expect(a.recentRecorded).toBe(3);
    expect(a.recentAbsent).toBe(3);
    expect(a.streak).toBe(3);

    // 결석 1주 + 나머지 기록 없음 → 목록에 올리지 않음
    const b = assessAbsence(student([], [RECENT[3]]), WEEKS);
    expect(b.recentAbsent).toBe(1);
    expect(b.include).toBe(false);
  });

  it('AR-03: 최근 4주 결석이 1주뿐이어도 3주 연속 결석이면 올린다', () => {
    // 평소 마지막 2주 결석 + 최근 첫 주 결석, 나머지 최근 3주는 기록 없음
    const a = assessAbsence(student(BASE.slice(0, 10), [...BASE, RECENT[0]]), WEEKS);
    expect(a.recentAbsent).toBe(1);
    expect(a.streak).toBe(3);
    expect(a.include).toBe(true);
  });

  it('AR-04: 평소엔 잘 나오다 최근 크게 줄면 평소/최근 출석률과 함께 표시한다', () => {
    const a = assessAbsence(student([...BASE, RECENT[0]], WEEKS), WEEKS);
    expect(a.baselineRate).toBe(100);
    expect(a.recentRate).toBe(25);
    expect(a.dropped).toBe(true);
    expect(a.lastPresentWeek).toBe(RECENT[0]);
  });

  it('AR-05: 평소 기록이 4주 미만이면 평소 출석률을 계산하지 않는다 (새로 온 학생)', () => {
    const a = assessAbsence(student([BASE[11]], [BASE[11], ...RECENT]), WEEKS);
    expect(a.baselineRate).toBeNull();
    expect(a.dropped).toBe(false);
  });

  it('AR-06: 최근 4주 안의 상담만 후속 조치로 본다', () => {
    const recent = assessAbsence(student([], RECENT, RECENT[1]), WEEKS);
    expect(recent.followUpDate).toBe(RECENT[1]);
    const old = assessAbsence(student([], RECENT, BASE[5]), WEEKS);
    expect(old.followUpDate).toBeNull();
  });
});

describe('compareAbsentees', () => {
  const base = { name: '가', streak: 2, dropped: false, absentWeeks: 2, followUpDate: null as string | null };

  it('AR-07: 상담록을 쓰면 상담 기록이 없는 학생이 먼저, 그다음 연속 결석이 긴 순서다', () => {
    const contacted = { ...base, name: '상담함', streak: 4, followUpDate: '2026-11-24' };
    const longStreak = { ...base, name: '연속4주', streak: 4 };
    const shortStreak = { ...base, name: '연속2주', streak: 2 };
    const sorted = [contacted, shortStreak, longStreak].sort((a, b) => compareAbsentees(a, b, true));
    expect(sorted.map((s) => s.name)).toEqual(['연속4주', '연속2주', '상담함']);
  });

  it('AR-08: 상담록을 쓰지 않으면 연속 결석 → 급감 → 결석 주 수 순서다', () => {
    const contacted = { ...base, name: '상담함', streak: 4, followUpDate: '2026-11-24' };
    const dropped = { ...base, name: '급감', dropped: true };
    const plain = { ...base, name: '보통', absentWeeks: 3 };
    const sorted = [plain, dropped, contacted].sort((a, b) => compareAbsentees(a, b, false));
    expect(sorted.map((s) => s.name)).toEqual(['상담함', '급감', '보통']);
  });

  it('AR-09: 날짜 라벨은 M/d 형식이다', () => {
    expect(shortDateLabel('2026-11-09')).toBe('11/9');
  });
});
