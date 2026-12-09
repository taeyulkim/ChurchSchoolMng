import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import DpStatusPage from '../page';
import { cancelDp, getDpHistory, getDpStatus, spendDp } from '@/lib/actions/dp';

vi.mock('@/lib/actions/dp', () => ({ getDpStatus: vi.fn(), getDpHistory: vi.fn(), cancelDp: vi.fn(), spendDp: vi.fn() }));
vi.mock('@/lib/date-kst', () => ({ getKstDateString: () => '2027-06-27' }));
vi.mock('next/navigation', () => ({ usePathname: () => '/dp/status' }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const history = [
  { id: 7, activity_date: '2027-06-20', code: 'quiz', points: 2, kind: 'grant' as const, reason: '미니퀴즈', corrects_id: null, created_at: '', recorded_by_name: '이교사' },
  { id: 6, activity_date: '2027-06-20', code: 'verse', points: 4, kind: 'grant' as const, reason: '암송', corrects_id: null, created_at: '', recorded_by_name: '이교사' },
  { id: 5, activity_date: '2027-06-13', code: 'manual', points: 5, kind: 'grant' as const, reason: '청소', corrects_id: null, created_at: '', recorded_by_name: '이교사' },
  { id: 8, activity_date: '2027-06-13', code: 'manual', points: -5, kind: 'correct' as const, reason: '취소: 청소', corrects_id: 5, created_at: '', recorded_by_name: '이교사' },
];

describe('DP 현황 화면', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getDpStatus).mockResolvedValue({
      success: true,
      data: {
        canWrite: true, canPromote: false, canEditRules: false,
        students: [{ id: 1, name: '가온' }, { id: 2, name: '나래' }],
        summary: [{ student_id: 1, accumulated: 50, balance: 20 }, { student_id: 2, accumulated: 12, balance: 12 }],
        promotions: [{ student_id: 1, level: 1 }],
        teams: [{ id: 10, name: '사랑' }, { id: 11, name: '믿음' }],
        teamMembers: [{ student_id: 1, group_id: 11 }, { student_id: 2, group_id: 10 }],
      },
    });
    vi.mocked(getDpHistory).mockResolvedValue({ success: true, data: history });
    vi.mocked(spendDp).mockResolvedValue({ success: true, data: { balance: 15 } });
    vi.mocked(cancelDp).mockResolvedValue({ success: true, data: null });
  });

  it('DS-01: 개인별 누적·잔액·배지와 모둠 순위를 보여 준다', async () => {
    render(<DpStatusPage />);
    const row = (await screen.findByRole('button', { name: '가온 기록' })).closest('tr')!;
    expect(within(row).getByText('50')).toBeInTheDocument();
    expect(within(row).getByText('20')).toBeInTheDocument();
    expect(within(row).getByText('Lv.1')).toBeInTheDocument();
    const teams = screen.getByRole('region', { name: '모둠 대항전' });
    expect(within(teams).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      expect.stringContaining('믿음'), expect.stringContaining('사랑'),
    ]);
  });

  it('DS-02: 시장 사용은 잔액을 넘으면 막고, 넘지 않으면 기록한다', async () => {
    const user = userEvent.setup();
    render(<DpStatusPage />);
    await user.click(await screen.findByRole('button', { name: '가온 기록' }));
    const points = await screen.findByLabelText('쓸 점수');
    await user.type(points, '25');
    await user.type(screen.getByLabelText('내용'), '문구');
    await user.click(screen.getByRole('button', { name: '시장 사용' }));
    expect(screen.getByText(/잔액\(20 DP\)보다 많이/)).toBeInTheDocument();
    expect(spendDp).not.toHaveBeenCalled();
    await user.clear(points);
    await user.type(points, '5');
    await user.click(screen.getByRole('button', { name: '시장 사용' }));
    expect(spendDp).toHaveBeenCalledWith({ studentId: 1, date: '2027-06-27', points: 5, reason: '문구' });
  });

  it('DS-03: 기타 지급은 취소할 수 있고, 이미 취소한 기록과 주일 입력 기록에는 취소 단추가 없다', async () => {
    const user = userEvent.setup();
    render(<DpStatusPage />);
    await user.click(await screen.findByRole('button', { name: '가온 기록' }));
    await screen.findByText('미니퀴즈');
    expect(screen.getAllByRole('button', { name: /취소$/ })).toHaveLength(1);
    expect(screen.getByText('취소됨')).toBeInTheDocument();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    await user.click(screen.getByRole('button', { name: '미니퀴즈 취소' }));
    expect(cancelDp).toHaveBeenCalledWith(7);
  });
});
