import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import DpRulesPage from '../page';
import { getDpRules, updateDpRule } from '@/lib/actions/dp';
import { DEFAULT_DP_RULES } from '@/lib/dp';

vi.mock('@/lib/actions/dp', () => ({ getDpRules: vi.fn(), updateDpRule: vi.fn() }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

describe('DP 기준표 설정', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getDpRules).mockResolvedValue({ success: true, data: { rules: DEFAULT_DP_RULES, canEditRules: true } });
    vi.mocked(updateDpRule).mockResolvedValue({ success: true, data: null });
  });

  it('DR-01: 마스터는 점수 범위를 고쳐 저장한다', async () => {
    const user = userEvent.setup();
    render(<DpRulesPage />);
    const max = await screen.findByLabelText('암송 최대');
    await user.clear(max);
    await user.type(max, '6');
    await user.click(screen.getByRole('button', { name: '암송 저장' }));
    expect(updateDpRule).toHaveBeenCalledWith('verse', { label: '암송', min_points: 3, max_points: 6 });
  });

  it('DR-02: 마스터가 아니면 보기만 한다', async () => {
    vi.mocked(getDpRules).mockResolvedValue({ success: true, data: { rules: DEFAULT_DP_RULES, canEditRules: false } });
    render(<DpRulesPage />);
    expect(await screen.findAllByText('3~5')).toHaveLength(2);
    expect(screen.queryByRole('button', { name: /저장/ })).not.toBeInTheDocument();
  });
});
