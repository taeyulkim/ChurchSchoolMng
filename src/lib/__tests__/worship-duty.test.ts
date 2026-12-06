import { describe, it, expect } from 'vitest';
import { diffDuties, dutyKey, fillFromPreviousMonth, offeringCounts, sundaysOfMonth, type DutyMap, type DutyValue } from '../worship-duty';

const named = (name: string, extra: Partial<DutyValue> = {}): DutyValue => ({ profile_id: null, student_id: null, name, ...extra });

describe('예배위원 계산', () => {
  it('WD-01: 한 달의 주일을 모두 찾는다', () => {
    expect(sundaysOfMonth(2027, 1)).toEqual(['2027-01-03', '2027-01-10', '2027-01-17', '2027-01-24', '2027-01-31']);
    expect(sundaysOfMonth(2027, 2)).toEqual(['2027-02-07', '2027-02-14', '2027-02-21', '2027-02-28']);
  });

  it('WD-02: 바뀐 칸만 저장 목록에 넣고 지운 칸은 null로 보낸다', () => {
    const saved: DutyMap = {
      [dutyKey('2027-01-03', 'prayer')]: named('가'),
      [dutyKey('2027-01-03', 'sermon')]: named('나'),
      [dutyKey('2027-01-10', 'prayer')]: named('다'),
    };
    const draft: DutyMap = {
      [dutyKey('2027-01-03', 'prayer')]: named('가'),
      [dutyKey('2027-01-03', 'sermon')]: named('라'),
      [dutyKey('2027-01-17', 'offering')]: named('마', { student_id: 5 }),
    };
    expect(diffDuties(saved, draft)).toEqual([
      { duty_date: '2027-01-03', role: 'sermon', value: named('라') },
      { duty_date: '2027-01-10', role: 'prayer', value: null },
      { duty_date: '2027-01-17', role: 'offering', value: named('마', { student_id: 5 }) },
    ]);
  });

  it('WD-03: 이름이 같아도 다른 사람이면 바뀐 것으로 본다', () => {
    const key = dutyKey('2027-01-03', 'offering');
    expect(diffDuties({ [key]: named('가', { student_id: 1 }) }, { [key]: named('가', { student_id: 2 }) })).toHaveLength(1);
  });

  it('WD-04: 1월은 작년 12월의 마지막 설교·축도·광고를 빈칸에만 가져온다', () => {
    const saved: DutyMap = {
      [dutyKey('2026-12-06', 'sermon')]: named('옛 설교'),
      [dutyKey('2026-12-27', 'sermon')]: named('설교자'),
      [dutyKey('2026-12-20', 'announcement')]: named('광고자'),
      [dutyKey('2026-12-27', 'prayer')]: named('기도자'),
    };
    const draft: DutyMap = { ...saved, [dutyKey('2027-01-10', 'sermon')]: named('초청 강사') };
    const filled = fillFromPreviousMonth(draft, 2027, 1);
    expect(filled[dutyKey('2027-01-03', 'sermon')].name).toBe('설교자');
    expect(filled[dutyKey('2027-01-10', 'sermon')].name).toBe('초청 강사');
    expect(filled[dutyKey('2027-01-31', 'announcement')].name).toBe('광고자');
    expect(filled[dutyKey('2027-01-03', 'benediction')]).toBeUndefined();
    expect(filled[dutyKey('2027-01-03', 'prayer')]).toBeUndefined();
  });

  it('WD-05: 헌금위원 횟수는 그 해 것만 학생별로 센다', () => {
    const counts = offeringCounts({
      [dutyKey('2026-12-27', 'offering')]: named('가', { student_id: 1 }),
      [dutyKey('2027-01-03', 'offering')]: named('가', { student_id: 1 }),
      [dutyKey('2027-01-10', 'offering')]: named('가', { student_id: 1 }),
      [dutyKey('2027-01-17', 'offering')]: named('직접 입력'),
      [dutyKey('2027-01-03', 'prayer')]: named('나', { student_id: 2 }),
    }, 2027);
    expect([...counts]).toEqual([[1, 2]]);
  });
});
