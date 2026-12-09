import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import DpMissionsPage from '../page';
import { completeMission, getDpMissions, promote } from '@/lib/actions/dp';
import { DEFAULT_DP_RULES } from '@/lib/dp';

vi.mock('@/lib/actions/dp', () => ({
  getDpMissions: vi.fn(), completeMission: vi.fn(), cancelMission: vi.fn(), promote: vi.fn(), cancelPromotion: vi.fn(),
}));
vi.mock('@/lib/date-kst', () => ({ getKstDateString: () => '2027-03-20' }));
vi.mock('next/navigation', () => ({ usePathname: () => '/dp/missions' }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const data = (extra = {}) => ({
  success: true,
  data: {
    canWrite: true, canPromote: true, canEditRules: false, rules: DEFAULT_DP_RULES,
    students: [{ id: 1, name: '가온' }, { id: 2, name: '나래' }],
    groups: [], members: [],
    missions: [
      { student_id: 1, level: 1, mission: 'A' as const, track: 'basic' as const, completed_on: '2027-02-28' },
      { student_id: 1, level: 1, mission: 'C' as const, track: 'basic' as const, completed_on: '2027-03-14' },
      { student_id: 2, level: 1, mission: 'A' as const, track: 'challenger' as const, completed_on: '2027-02-28' },
    ],
    promotions: [],
    ...extra,
  },
});

describe('DP 미션·승급 화면', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getDpMissions).mockResolvedValue(data());
    vi.mocked(completeMission).mockResolvedValue({ success: true, data: null });
    vi.mocked(promote).mockResolvedValue({ success: true, data: null });
  });

  it('DM-01: 이번 분기 레벨을 열고, 미션 2개를 마친 학생만 승급할 수 있다', async () => {
    const user = userEvent.setup();
    render(<DpMissionsPage />);
    await user.click(await screen.findByRole('button', { name: '가온 승급' }));
    expect(getDpMissions).toHaveBeenCalledWith(2027);
    expect(screen.queryByRole('button', { name: '나래 승급' })).not.toBeInTheDocument();
    expect(promote).toHaveBeenCalledWith({ studentId: 1, year: 2027, level: 1, date: '2027-03-20' });
  });

  it('DM-02: 미션을 챌린저로 완료하면 그 미션 점수로 기록한다', async () => {
    const user = userEvent.setup();
    render(<DpMissionsPage />);
    expect(await screen.findByRole('button', { name: '나래 미션 A' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: '나래 미션 B' }));
    await user.click(await screen.findByRole('radio', { name: /챌린저/ }));
    await user.click(screen.getByRole('button', { name: '완료 처리' }));
    expect(completeMission).toHaveBeenCalledWith({ studentId: 2, year: 2027, level: 1, mission: 'B', track: 'challenger', points: 15, date: '2027-03-20' });
  });

  it('DM-03: 관리자가 아니면 승급 대상만 표시하고 승급 단추는 없다', async () => {
    vi.mocked(getDpMissions).mockResolvedValue(data({ canPromote: false }));
    render(<DpMissionsPage />);
    expect(await screen.findByText('승급 대상')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '가온 승급' })).not.toBeInTheDocument();
  });
});
