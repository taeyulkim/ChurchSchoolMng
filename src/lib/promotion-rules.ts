import type { Department } from '@/lib/departments';

export type PromotionResult =
  | { kind: 'assign'; department: Department; grade: string | null }
  | { kind: 'graduate'; age: number };

/**
 * 생년월일과 기준 연도로 부서/학년을 계산합니다.
 * 나이는 "그 해 기준 만 나이"(year - 출생연도)로 계산합니다.
 *   6세 이하 유치부 / 7~12세 어린이부(초1~초6) / 13~18세 청소년부(중1~고3)
 *   19세 이상은 졸업으로 보고 진급 적용 시 비활성화합니다.
 * (유아부·청년부는 운영하지 않아 배정하지 않습니다.)
 */
export function computePromotion(birthDate: string, year: number): PromotionResult {
  const birthYear = new Date(birthDate).getUTCFullYear();
  const age = year - birthYear;

  if (age <= 6) return { kind: 'assign', department: '유치부', grade: null };
  if (age <= 12) return { kind: 'assign', department: '어린이부', grade: `초${age - 6}` };
  if (age <= 18) {
    const n = age - 12;
    return n <= 3
      ? { kind: 'assign', department: '청소년부', grade: `중${n}` }
      : { kind: 'assign', department: '청소년부', grade: `고${n - 3}` };
  }
  return { kind: 'graduate', age };
}
