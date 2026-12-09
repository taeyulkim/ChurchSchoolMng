import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ExportKeysPage from '../page';
import { createExportKey, listExportKeys, revokeExportKey } from '@/lib/actions/export-keys';

vi.mock('@/lib/actions/export-keys', () => ({ listExportKeys: vi.fn(), createExportKey: vi.fn(), revokeExportKey: vi.fn() }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const row = (id: number, label: string, extra = {}) => ({ id, label, created_at: '2026-12-10T01:00:00Z', last_used_at: null, revoked_at: null, ...extra });

describe('제작 도구 키 설정', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(listExportKeys).mockResolvedValue({ success: true, data: [row(1, '예전 PC', { revoked_at: '2026-12-11T00:00:00Z' }), row(2, '부장님 PC')] });
    vi.mocked(createExportKey).mockResolvedValue({ success: true, data: { setup: 'CSMWEEK1.abc' } });
    vi.mocked(revokeExportKey).mockResolvedValue({ success: true, data: null });
  });

  it('EP-01: 만들면 설정 문자열을 한 번 보여 주고, 닫으면 다시 볼 수 없다', async () => {
    const user = userEvent.setup();
    render(<ExportKeysPage />);
    await user.click(await screen.findByRole('button', { name: '키 만들기' }));
    expect(createExportKey).toHaveBeenCalledWith('이 PC');
    expect(await screen.findByDisplayValue('CSMWEEK1.abc')).toBeInTheDocument();
    expect(screen.getByText(/fetch_week\.py --setup/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '다 붙여넣었어요' }));
    expect(screen.queryByDisplayValue('CSMWEEK1.abc')).not.toBeInTheDocument();
    expect(listExportKeys).toHaveBeenCalledTimes(2);
  });

  it('EP-02: 끊긴 키는 끊김으로, 살아 있는 키는 확인 후 끊는다', async () => {
    const user = userEvent.setup();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(<ExportKeysPage />);
    expect(await screen.findByText('끊김')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '예전 PC 끊기' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '부장님 PC 끊기' }));
    expect(window.confirm).toHaveBeenCalled();
    expect(revokeExportKey).toHaveBeenCalledWith(2);
  });

  it('EP-03: 마스터가 아니면 안내만 보인다', async () => {
    vi.mocked(listExportKeys).mockResolvedValue({ success: false, error: '제작 도구 키는 마스터 관리자만 다룰 수 있습니다.' });
    render(<ExportKeysPage />);
    expect(await screen.findByText('제작 도구 키는 마스터 관리자만 다룰 수 있습니다.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '키 만들기' })).not.toBeInTheDocument();
  });
});
