'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { encodeSetup } from '@/lib/export-keys';
import { ActionResponse } from './types';
import { isMasterAdmin } from './user';
import { handleSupabaseError } from './utils';

/** 목록에 보이는 칸. 키 해시는 읽지 않는다(DB에서도 막혀 있음). */
export interface ExportKeyRow {
  id: number;
  label: string;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
}

const NO_MASTER = '제작 도구 키는 마스터 관리자만 다룰 수 있습니다.';
const COLUMNS = 'id, label, created_at, last_used_at, revoked_at';

const isMock = () => !process.env.NEXT_PUBLIC_SUPABASE_URL;
const mockKeys: ExportKeyRow[] = [];

export async function listExportKeys(): Promise<ActionResponse<ExportKeyRow[]>> {
  if (!(await isMasterAdmin())) return { success: false, error: NO_MASTER };
  if (isMock()) return { success: true, data: [...mockKeys].reverse() };
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.from('export_keys').select(COLUMNS).order('id', { ascending: false });
    if (error) return handleSupabaseError(error);
    return { success: true, data: (data ?? []) as ExportKeyRow[] };
  } catch (err) {
    return handleSupabaseError(err);
  }
}

/** 새 키를 만들고 설정 문자열을 돌려준다. 키 원문은 이때 한 번만 나간다. */
export async function createExportKey(label: string): Promise<ActionResponse<{ setup: string }>> {
  if (!(await isMasterAdmin())) return { success: false, error: NO_MASTER };
  const name = label.trim();
  if (!name) return { success: false, error: '키 이름을 적어 주세요.' };
  if (name.length > 40) return { success: false, error: '키 이름은 40자 안으로 적어 주세요.' };
  try {
    let key: string;
    if (isMock()) {
      key = `csm_${crypto.randomUUID().replaceAll('-', '')}${crypto.randomUUID().replaceAll('-', '')}`;
      mockKeys.push({ id: mockKeys.length + 1, label: name, created_at: new Date().toISOString(), last_used_at: null, revoked_at: null });
    } else {
      const supabase = await createClient();
      const { data, error } = await supabase.rpc('create_export_key' as never, { p_label: name } as never);
      if (error) return handleSupabaseError(error);
      key = data as unknown as string;
    }
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'http://mock.local';
    const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? (isMock() ? 'mock-anon-key' : '');
    if (!anon) return { success: false, error: '앱 설정에 Supabase 공개 키가 없습니다.' };
    revalidatePath('/settings/export-keys');
    return { success: true, data: { setup: encodeSetup({ url, anon_key: anon, key }) } };
  } catch (err) {
    return handleSupabaseError(err);
  }
}

export async function revokeExportKey(id: number): Promise<ActionResponse<null>> {
  if (!(await isMasterAdmin())) return { success: false, error: NO_MASTER };
  try {
    if (isMock()) {
      const row = mockKeys.find((k) => k.id === id);
      if (row && !row.revoked_at) row.revoked_at = new Date().toISOString();
    } else {
      const supabase = await createClient();
      const { error } = await supabase.rpc('revoke_export_key' as never, { p_id: id } as never);
      if (error) return handleSupabaseError(error);
    }
    revalidatePath('/settings/export-keys');
    return { success: true, data: null };
  } catch (err) {
    return handleSupabaseError(err);
  }
}
