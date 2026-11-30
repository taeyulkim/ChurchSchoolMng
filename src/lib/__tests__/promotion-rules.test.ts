import { describe, it, expect } from 'vitest';
import { computePromotion } from '../promotion-rules';

const YEAR = 2027;
const born = (age: number) => `${YEAR - age}-06-15`;

describe('computePromotion', () => {
  it('R-01: 4세 이하도 유아부가 아니라 유치부로 배정한다', () => {
    expect(computePromotion(born(2), YEAR)).toEqual({ kind: 'assign', department: '유치부', grade: null });
    expect(computePromotion(born(4), YEAR)).toEqual({ kind: 'assign', department: '유치부', grade: null });
    expect(computePromotion(born(6), YEAR)).toEqual({ kind: 'assign', department: '유치부', grade: null });
  });

  it('R-02: 어린이부와 청소년부 학년 계산은 그대로다', () => {
    expect(computePromotion(born(7), YEAR)).toEqual({ kind: 'assign', department: '어린이부', grade: '초1' });
    expect(computePromotion(born(12), YEAR)).toEqual({ kind: 'assign', department: '어린이부', grade: '초6' });
    expect(computePromotion(born(13), YEAR)).toEqual({ kind: 'assign', department: '청소년부', grade: '중1' });
    expect(computePromotion(born(18), YEAR)).toEqual({ kind: 'assign', department: '청소년부', grade: '고3' });
  });

  it('R-03: 19세 이상은 청년부가 아니라 졸업(비활성화 대상)이다', () => {
    expect(computePromotion(born(19), YEAR)).toEqual({ kind: 'graduate', age: 19 });
    expect(computePromotion(born(25), YEAR)).toEqual({ kind: 'graduate', age: 25 });
  });
});
