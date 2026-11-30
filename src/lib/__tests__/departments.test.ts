import { describe, it, expect } from 'vitest';
import { ACTIVE_DEPARTMENTS, departmentOptions } from '../departments';

describe('departments', () => {
  it('D-01: 운영 중인 부서에는 유아부와 청년부가 없다', () => {
    expect(ACTIVE_DEPARTMENTS).toEqual(['유치부', '어린이부', '청소년부']);
  });

  it('D-02: 새로 고르는 경우 운영 중인 부서만 보여준다', () => {
    expect(departmentOptions()).toEqual(['유치부', '어린이부', '청소년부']);
    expect(departmentOptions('어린이부')).toEqual(['유치부', '어린이부', '청소년부']);
  });

  it('D-03: 기존 값이 숨긴 부서면 그 부서를 목록에 남긴다', () => {
    expect(departmentOptions('청년부')).toEqual(['유치부', '어린이부', '청소년부', '청년부']);
  });
});
