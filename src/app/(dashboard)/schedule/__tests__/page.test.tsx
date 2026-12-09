import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import SchedulePage from '../page';
import { getCurrentProfile, isMasterAdmin } from '@/lib/actions/user';
import { getScheduleItems } from '@/lib/actions/schedule';

vi.mock('@/lib/actions/user', () => ({ getCurrentProfile: vi.fn(), isMasterAdmin: vi.fn() }));
vi.mock('@/lib/actions/schedule', () => ({ getScheduleItems: vi.fn() }));
vi.mock('@/components/schedule/event-form', () => ({ EventForm: () => null }));

const item = (title: string, event_date: string, end_date: string | null = null) => ({
  id: title, title, event_date, end_date, location: null, type: 'special' as const, department: '어린이부', isBirthday: false,
});

describe('일정 관리 화면', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-02-18T10:00:00+09:00') });
    vi.mocked(isMasterAdmin).mockResolvedValue(false);
    vi.mocked(getScheduleItems).mockResolvedValue({
      success: true,
      data: [
        item('새봄 성경학교', '2027-02-20T00:00:00+09:00', '2027-02-21T23:59:00+09:00'),
        item('교사회의', '2027-02-20T13:00:00+09:00'),
      ],
    });
  });

  afterEach(() => vi.useRealTimers());

  it('SC-01: 관리자에게는 연간 교육계획 단추가 보인다', async () => {
    vi.mocked(getCurrentProfile).mockResolvedValue({ success: true, data: { role: 'admin', status: 'approved', department: '어린이부' } as never });
    render(<SchedulePage />);
    expect(await screen.findByRole('link', { name: '연간 교육계획' })).toHaveAttribute('href', '/schedule/annual-plan');
  });

  it('SC-02: 일반 교사에게는 단추가 없다', async () => {
    vi.mocked(getCurrentProfile).mockResolvedValue({ success: true, data: { role: 'teacher', status: 'approved', department: '어린이부' } as never });
    render(<SchedulePage />);
    expect(await screen.findByText('새봄 성경학교')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '연간 교육계획' })).not.toBeInTheDocument();
  });

  it('SC-03: 시각 없이 올린 여러 날 행사는 종일로 보여준다', async () => {
    vi.mocked(getCurrentProfile).mockResolvedValue({ success: true, data: { role: 'teacher', status: 'approved', department: '어린이부' } as never });
    render(<SchedulePage />);
    expect(await screen.findByText('종일 (~2/21)')).toBeInTheDocument();
    expect(screen.getByText('오후 1:00')).toBeInTheDocument();
  });
});
