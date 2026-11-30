export type Department = '유아부' | '유치부' | '어린이부' | '청소년부' | '청년부';

/**
 * 현재 운영 중인 부서.
 * 유아부·청년부는 사용하지 않아 화면의 부서 선택/통계에서 숨깁니다.
 * DB에는 두 부서 값이 그대로 남아 있어, 이미 그 부서로 등록된 데이터는 유지됩니다.
 */
export const ACTIVE_DEPARTMENTS: readonly Department[] = ['유치부', '어린이부', '청소년부'];

/**
 * 부서 선택 목록. 수정 중인 항목이 숨긴 부서에 속해 있으면 그 부서도 함께 보여줘
 * 기존 값이 선택 상자에서 사라지지 않게 합니다.
 */
export function departmentOptions(current?: string | null): Department[] {
  const list: Department[] = [...ACTIVE_DEPARTMENTS];
  if (current && !list.includes(current as Department)) list.push(current as Department);
  return list;
}
