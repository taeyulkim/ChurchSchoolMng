import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createExportKey, listExportKeys, revokeExportKey } from '../export-keys';
import { decodeSetup } from '@/lib/export-keys';

const isMasterAdmin = vi.fn();
const rpc = vi.fn();
const select = vi.fn();

vi.mock('../user', () => ({ isMasterAdmin: () => isMasterAdmin() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    rpc: (...args: unknown[]) => rpc(...args),
    from: () => ({ select: (...args: unknown[]) => ({ order: () => select(...args) }) }),
  })),
}));

const KEY = `csm_${'b'.repeat(64)}`;

beforeEach(() => {
  vi.clearAllMocks();
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://abc.supabase.co';
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';
  isMasterAdmin.mockResolvedValue(true);
  rpc.mockResolvedValue({ data: KEY, error: null });
  select.mockResolvedValue({ data: [], error: null });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('제작 도구 키 서버 동작', () => {
  it('PK-01: 마스터가 아니면 목록·만들기·끊기 모두 거절하고 DB를 부르지 않는다', async () => {
    isMasterAdmin.mockResolvedValue(false);
    for (const res of [await listExportKeys(), await createExportKey('PC'), await revokeExportKey(1)]) {
      expect(res).toEqual({ success: false, error: '제작 도구 키는 마스터 관리자만 다룰 수 있습니다.' });
    }
    expect(rpc).not.toHaveBeenCalled();
    expect(select).not.toHaveBeenCalled();
  });

  it('PK-02: 만들면 주소·공개 키·새 키를 담은 설정 문자열을 돌려준다', async () => {
    const res = await createExportKey('  부장님 PC ');
    expect(rpc).toHaveBeenCalledWith('create_export_key', { p_label: '부장님 PC' });
    expect(res.success).toBe(true);
    expect(decodeSetup(res.data!.setup)).toEqual({ url: 'https://abc.supabase.co', anon_key: 'anon-key', key: KEY });
  });

  it('PK-03: 이름이 비면 거절한다', async () => {
    expect(await createExportKey('   ')).toEqual({ success: false, error: '키 이름을 적어 주세요.' });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('PK-04: 목록은 해시 없이 필요한 칸만 읽는다', async () => {
    select.mockResolvedValue({ data: [{ id: 1, label: 'PC', created_at: '2026-12-10', last_used_at: null, revoked_at: null }], error: null });
    const res = await listExportKeys();
    expect(select).toHaveBeenCalledWith('id, label, created_at, last_used_at, revoked_at');
    expect(res.data).toHaveLength(1);
  });

  it('PK-05: 끊기는 DB 함수를 부른다', async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    expect(await revokeExportKey(3)).toEqual({ success: true, data: null });
    expect(rpc).toHaveBeenCalledWith('revoke_export_key', { p_id: 3 });
  });
});
