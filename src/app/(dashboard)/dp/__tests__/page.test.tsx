import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import DpWeekPage from '../page';
import { getDpWeek, saveDpWeek } from '@/lib/actions/dp';
import { DEFAULT_DP_RULES } from '@/lib/dp';

vi.mock('@/lib/actions/dp', () => ({ getDpWeek: vi.fn(), saveDpWeek: vi.fn(), grantDp: vi.fn() }));
vi.mock('@/lib/date-kst', () => ({ getKstDateString: () => '2027-01-05' }));
vi.mock('next/navigation', () => ({ usePathname: () => '/dp' }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const week = (extra = {}) => ({
  success: true,
  data: {
    canWrite: true, canPromote: false, canEditRules: false, group: 10, rules: DEFAULT_DP_RULES,
    groups: [{ id: 10, name: '1반' }, { id: 11, name: '2반' }],
    students: [{ id: 1, name: '가온' }, { id: 2, name: '나래' }],
    saved: [{ student_id: 1, code: 'verse' as const, points: 4 }],
    presentIds: [2],
    ...extra,
  },
});

describe('DP 주일 입력 화면', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getDpWeek).mockResolvedValue(week());
    vi.mocked(saveDpWeek).mockResolvedValue({ success: true, data: { written: 3 } });
  });

  it('DW-01: 지난 주일의 첫 분반을 열고, 출석부의 출석이 미리 체크된다', async () => {
    render(<DpWeekPage />);
    expect(await screen.findByRole('button', { name: '나래 출석' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: '가온 출석' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: '가온 암송 4점' })).toHaveAttribute('aria-pressed', 'true');
    expect(getDpWeek).toHaveBeenCalledWith('2027-01-03', 'auto');
  });

  it('DW-02: 체크한 칸과 미리 체크된 출석만 저장한다', async () => {
    const user = userEvent.setup();
    render(<DpWeekPage />);
    await user.click(await screen.findByRole('button', { name: '가온 출석' }));
    expect(screen.getAllByText('출석부에서 가져옴')).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: '나래 성경책' }));
    // 교사가 직접 누른 줄은 더 이상 '출석부에서 가져옴'이 아니다
    expect(screen.queryByText('출석부에서 가져옴')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /이 반 저장/ }));
    expect(saveDpWeek).toHaveBeenCalledWith('2027-01-03', [
      { student_id: 1, code: 'attendance', points: 2 },
      { student_id: 2, code: 'attendance', points: 2 },
      { student_id: 2, code: 'bible', points: 2 },
    ]);
    expect(getDpWeek).toHaveBeenCalledTimes(2);
  });

  it('DW-03: 다음 주로 넘기면 같은 분반을 연다', async () => {
    const user = userEvent.setup();
    render(<DpWeekPage />);
    await user.click(await screen.findByRole('button', { name: '다음 주' }));
    expect(getDpWeek).toHaveBeenLastCalledWith('2027-01-10', 10);
  });

  it('DW-04: 권한이 없으면 보기만 한다', async () => {
    vi.mocked(getDpWeek).mockResolvedValue(week({ canWrite: false }));
    render(<DpWeekPage />);
    expect(await screen.findByRole('button', { name: '가온 출석' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: /이 반 저장/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '기타 지급' })).not.toBeInTheDocument();
    expect(screen.getByText(/보기만 할 수 있습니다/)).toBeInTheDocument();
  });
});
