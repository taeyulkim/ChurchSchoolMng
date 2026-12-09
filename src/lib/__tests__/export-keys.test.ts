import { describe, it, expect } from 'vitest';
import { decodeSetup, encodeSetup, SETUP_PREFIX } from '../export-keys';

const setup = { url: 'https://abc.supabase.co', anon_key: 'eyJhbGciOi.x.y', key: `csm_${'a'.repeat(64)}` };

describe('제작 도구 설정 문자열', () => {
  it('EK-01: 한 줄 문자열로 만들고 그대로 되돌린다', () => {
    const text = encodeSetup(setup);
    expect(text.startsWith(SETUP_PREFIX)).toBe(true);
    expect(text).not.toMatch(/\s/);
    expect(decodeSetup(text)).toEqual(setup);
  });

  it('EK-02: 앞뒤 공백·줄바꿈이 섞여 붙여넣어도 읽는다', () => {
    const text = encodeSetup(setup);
    expect(decodeSetup(`  ${text.slice(0, 20)}\n${text.slice(20)}  \n`)).toEqual(setup);
  });

  it('EK-03: 다른 문자열은 null', () => {
    expect(decodeSetup('')).toBeNull();
    expect(decodeSetup('csm_abc')).toBeNull();
    expect(decodeSetup(`${SETUP_PREFIX}!!!`)).toBeNull();
    expect(decodeSetup(`${SETUP_PREFIX}${btoa('{"url":"x"}')}`)).toBeNull();
  });
});
