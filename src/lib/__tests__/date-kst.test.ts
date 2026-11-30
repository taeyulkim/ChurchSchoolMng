import { describe, it, expect } from 'vitest';
import { getKstMonthStartIso } from '../date-kst';

describe('getKstMonthStartIso', () => {
  it('K-01: 한국 시간 기준 이번 달 1일 0시를 UTC로 돌려준다', () => {
    // UTC 11/15 03:00 = KST 11/15 12:00 → KST 11/1 00:00 = UTC 10/31 15:00
    expect(getKstMonthStartIso(new Date('2026-11-15T03:00:00Z'))).toBe('2026-10-31T15:00:00.000Z');
  });

  it('K-02: UTC로는 지난달이어도 한국은 이미 새 달이면 새 달 기준이다', () => {
    // UTC 11/30 16:00 = KST 12/1 01:00
    expect(getKstMonthStartIso(new Date('2026-11-30T16:00:00Z'))).toBe('2026-11-30T15:00:00.000Z');
  });
});
