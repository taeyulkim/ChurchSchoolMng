/**
 * 제작 도구 키 설정 문자열.
 * PC의 제작 프로그램(tools/fetch_week.py)이 처음 한 번 붙여넣는 한 줄입니다.
 * Supabase 주소, 공개(anon) 키, 제작 도구 키를 담습니다. 공개 키는 원래 앱 화면에도 실려 있는 값입니다.
 */
export const SETUP_PREFIX = 'CSMWEEK1.';

export interface WeekSetup {
  url: string;
  anon_key: string;
  key: string;
}

export function encodeSetup({ url, anon_key, key }: WeekSetup): string {
  return SETUP_PREFIX + btoa(JSON.stringify({ url, anon_key, key }));
}

export function decodeSetup(text: string): WeekSetup | null {
  const compact = text.replace(/\s+/g, '');
  if (!compact.startsWith(SETUP_PREFIX)) return null;
  try {
    const value = JSON.parse(atob(compact.slice(SETUP_PREFIX.length))) as Partial<WeekSetup>;
    const { url, anon_key, key } = value;
    if (typeof url !== 'string' || typeof anon_key !== 'string' || typeof key !== 'string' || !url || !anon_key || !key) return null;
    return { url, anon_key, key };
  } catch {
    return null;
  }
}
