import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import DutiesPage from '../page';
import { getWorshipDuties, saveWorshipDuties } from '@/lib/actions/worship-duty';
import type { DutyMap, DutyValue } from '@/lib/worship-duty';

let now = new Date(2027, 0, 1, 9);
vi.mock('@/lib/actions/worship-duty', () => ({ getWorshipDuties: vi.fn(), saveWorshipDuties: vi.fn() }));
vi.mock('@/lib/date-kst', () => ({ getKstNow: () => now }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

const named = (name: string, extra: Partial<DutyValue> = {}): DutyValue => ({ profile_id: null, student_id: null, name, ...extra });
const data = (canEdit = true) => ({
  canEdit,
  duties: {
    '2026-12-27|sermon': named('설교자'),
    '2027-01-03|prayer': named('교사가', { profile_id: 'u1' }),
    '2027-01-10|offering': named('학생가', { student_id: 1 }),
  } as DutyMap,
  students: [{
    id: 1, name: '학생가', department: '어린이부', grade: '초3', birth_date: '2018-01-01', is_active: true, created_at: null,
  }],
  teachers: [{ id: 'u1', name: '교사가', department: '어린이부' }, { id: 'u2', name: '교사나', department: '어린이부' }],
});

describe('예배위원 화면', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    now = new Date(2027, 0, 1, 9);
    vi.mocked(getWorshipDuties).mockResolvedValue({ success: true, data: data() });
    vi.mocked(saveWorshipDuties).mockResolvedValue({ success: true, data: 1 });
  });
  afterEach(() => vi.restoreAllMocks());

  it('DP-01: 한 달의 주일 5개와 저장된 위원을 보여준다', async () => {
    render(<DutiesPage />);
    expect(await screen.findByLabelText('1월 3일 예배기도')).toHaveValue('t:u1');
    expect(screen.getAllByLabelText(/예배기도$/)).toHaveLength(5);
    expect(screen.getByLabelText('1월 10일 헌금위원')).toHaveValue('s:1');
    expect(screen.getAllByRole('option', { name: '학생가 (초3 · 1회)' }).length).toBeGreaterThan(0);
  });

  it('DP-02: 다가오는 주일이 다음 달이면 다음 달을 연다', async () => {
    now = new Date(2026, 11, 28, 9);
    render(<DutiesPage />);
    expect(await screen.findByText('2027년 1월')).toBeInTheDocument();
    expect(getWorshipDuties).toHaveBeenCalledWith('어린이부', 2027);
  });

  it('DP-03: 바꾼 칸만 저장한다', async () => {
    const user = userEvent.setup();
    render(<DutiesPage />);
    await user.selectOptions(await screen.findByLabelText('1월 17일 광고/환영'), 't:u2');
    await user.selectOptions(screen.getByLabelText('1월 3일 예배기도'), '');
    await user.click(screen.getByRole('button', { name: '저장' }));
    expect(saveWorshipDuties).toHaveBeenCalledWith('어린이부', [
      { duty_date: '2027-01-03', role: 'prayer', value: null },
      { duty_date: '2027-01-17', role: 'announcement', value: named('교사나', { profile_id: 'u2' }) },
    ]);
  });

  it('DP-04: 목록에 없는 사람은 직접 적을 수 있다', async () => {
    const user = userEvent.setup();
    render(<DutiesPage />);
    await user.selectOptions(await screen.findByLabelText('1월 24일 설교'), 'custom');
    await user.type(screen.getByLabelText('1월 24일 설교 이름'), '초청 강사');
    await user.click(screen.getByRole('button', { name: '저장' }));
    expect(saveWorshipDuties).toHaveBeenCalledWith('어린이부', [
      { duty_date: '2027-01-24', role: 'sermon', value: named('초청 강사') },
    ]);
  });

  it('DP-05: 저장하지 않고 달을 바꾸면 먼저 묻고, 취소하면 그대로 둔다', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const user = userEvent.setup();
    render(<DutiesPage />);
    await user.selectOptions(await screen.findByLabelText('1월 17일 광고/환영'), 't:u2');
    await user.click(screen.getByRole('button', { name: '다음 달' }));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('1월 17일 광고/환영')).toHaveValue('t:u2');
  });

  it('DP-06: 지난달 설교자를 빈칸에 가져온다', async () => {
    const user = userEvent.setup();
    render(<DutiesPage />);
    await user.click(await screen.findByRole('button', { name: /지난달/ }));
    expect(screen.getByLabelText('1월 31일 설교 이름')).toHaveValue('설교자');
    expect(saveWorshipDuties).not.toHaveBeenCalled();
  });

  it('DP-07: 고칠 수 없는 계정은 이름만 본다', async () => {
    vi.mocked(getWorshipDuties).mockResolvedValue({ success: true, data: data(false) });
    render(<DutiesPage />);
    expect(await screen.findByText('교사가')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /저장|지난달/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('1월 3일 예배기도')).not.toBeInTheDocument();
  });

  it('DP-08: 저장에 실패하면 고친 내용이 남아 있다', async () => {
    vi.mocked(saveWorshipDuties).mockResolvedValue({ success: false, error: '오류' });
    const user = userEvent.setup();
    render(<DutiesPage />);
    await user.selectOptions(await screen.findByLabelText('1월 17일 광고/환영'), 't:u2');
    await user.click(screen.getByRole('button', { name: '저장' }));
    expect(await screen.findByRole('button', { name: '저장' })).toBeEnabled();
    expect(screen.getByLabelText('1월 17일 광고/환영')).toHaveValue('t:u2');
  });

  it('DP-09: 목록에 없는 교사도 저장된 이름으로 보인다', async () => {
    const withGone = data();
    withGone.duties['2027-01-03|prayer'] = named('옛 교사', { profile_id: 'gone' });
    vi.mocked(getWorshipDuties).mockResolvedValue({ success: true, data: withGone });
    render(<DutiesPage />);
    expect(await screen.findByLabelText('1월 3일 예배기도')).toHaveDisplayValue('옛 교사');
  });

  it('DP-10: 불러오지 못하면 안내와 다시 시도를 보여준다', async () => {
    vi.mocked(getWorshipDuties).mockResolvedValueOnce({ success: false, error: '오류' });
    const user = userEvent.setup();
    render(<DutiesPage />);
    await user.click(await screen.findByRole('button', { name: '다시 시도' }));
    expect(await screen.findByLabelText('1월 3일 예배기도')).toBeInTheDocument();
  });
});
