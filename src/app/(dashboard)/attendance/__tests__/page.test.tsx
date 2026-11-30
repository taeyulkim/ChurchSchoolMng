import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AttendancePage from '../page';
import type { Database } from '@/lib/supabase/database.types';

type StudentRow = Database['public']['Tables']['students']['Row'];

const upsertAttendance = vi.fn();
const grantAttendanceTalents = vi.fn();
const toastSuccess = vi.fn();
const toastInfo = vi.fn();

vi.mock('@/lib/actions/student', () => ({
  getStudents: vi.fn().mockResolvedValue({
    success: true,
    data: [
      { id: 1, name: '김하은', department: '어린이부', school: null, grade: null },
      { id: 2, name: '박준서', department: '어린이부', school: null, grade: null },
      { id: 3, name: '이서윤', department: '어린이부', school: null, grade: null },
      { id: 9, name: '최청소', department: '청소년부', school: null, grade: null },
    ] as unknown as StudentRow[],
  }),
}));
vi.mock('@/lib/actions/attendance', () => ({
  // 다른 부서(청소년부) 학생 1명은 이미 출석으로 저장되어 있음
  getAttendanceByDate: vi.fn().mockResolvedValue({
    success: true,
    data: [{ id: 1, student_id: 9, attendance_date: '2026-11-29', is_present: true }],
  }),
  upsertAttendance: (...args: unknown[]) => upsertAttendance(...args),
  grantAttendanceTalents: (...args: unknown[]) => grantAttendanceTalents(...args),
}));
vi.mock('@/components/attendance/attendance-qr-scan-dialog', () => ({ AttendanceQrScanDialog: () => null }));
vi.mock('sonner', () => ({ toast: { success: (m: string) => toastSuccess(m), error: vi.fn(), info: (m: string) => toastInfo(m) } }));

async function renderLoaded() {
  const user = userEvent.setup();
  render(<AttendancePage />);
  await screen.findByText('김하은');
  return user;
}

describe('AttendancePage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    upsertAttendance.mockResolvedValue({ success: true, data: [] });
    grantAttendanceTalents.mockResolvedValue({ success: true, data: { count: 2, amount: 2 } });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('AP-01: 저장 버튼은 하단 고정 바에 하나만 있고, 체크하면 출석 인원과 저장 안 된 변경 수가 보인다', async () => {
    const user = await renderLoaded();

    expect(screen.getAllByRole('button', { name: /출석 저장/ })).toHaveLength(1);
    const bar = screen.getByRole('region', { name: '출석 저장' });
    expect(within(bar).getByText('어린이부 출석 0 / 3명')).toBeInTheDocument();
    expect(within(bar).getByText('저장된 상태입니다')).toBeInTheDocument();

    await user.click(screen.getByText('김하은'));
    await user.click(screen.getByText('이서윤'));

    expect(within(bar).getByText('어린이부 출석 2 / 3명')).toBeInTheDocument();
    expect(within(bar).getByText('저장 안 된 변경 2건')).toBeInTheDocument();
  });

  it('AP-02: 저장 안내의 출석 인원은 다른 부서를 빼고 지금 부서만 센다', async () => {
    const user = await renderLoaded();

    await user.click(screen.getByText('김하은'));
    await user.click(screen.getByRole('button', { name: /출석 저장/ }));

    await waitFor(() => expect(upsertAttendance).toHaveBeenCalledTimes(1));
    const records = upsertAttendance.mock.calls[0][0] as { student_id: number; is_present: boolean }[];
    expect(records.map((r) => r.student_id)).toEqual([1, 2, 3]);

    // 청소년부 1명이 이미 출석이지만, 안내에는 어린이부 1명만 나와야 함 (이전에는 2명으로 표시)
    await waitFor(() => expect(toastSuccess).toHaveBeenCalled());
    expect(toastSuccess.mock.calls[0][0]).toContain('출석: 1명 / 3명');

    const bar = screen.getByRole('region', { name: '출석 저장' });
    expect(within(bar).getByText('저장된 상태입니다')).toBeInTheDocument();
  });

  it('AP-03: 저장하지 않고 다른 메뉴 링크를 누르면 확인하고, 취소하면 이동을 막는다', async () => {
    const user = await renderLoaded();
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);

    const link = document.createElement('a');
    link.href = '/talent';
    link.textContent = '달란트 메뉴';
    document.body.appendChild(link);

    // 변경이 없을 때는 묻지 않음
    let event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    link.dispatchEvent(event);
    expect(confirmSpy).not.toHaveBeenCalled();

    await user.click(screen.getByText('박준서'));

    event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    link.dispatchEvent(event);
    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(true);

    // 확인을 누르면 막지 않음
    confirmSpy.mockReturnValue(true);
    event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    link.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);

    link.remove();
  });

  it('AP-04: 저장하지 않은 체크가 있으면 새로고침/창 닫기 경고를 건다', async () => {
    const user = await renderLoaded();

    const clean = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(clean);
    expect(clean.defaultPrevented).toBe(false);

    await user.click(screen.getByText('김하은'));

    const dirty = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(dirty);
    expect(dirty.defaultPrevented).toBe(true);
  });

  it('AP-05: 저장 안 된 체크가 있을 때 달란트 일괄 부여를 누르면 먼저 확인하고, 취소하면 아무것도 하지 않는다', async () => {
    const user = await renderLoaded();
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);

    await user.click(screen.getByText('김하은'));
    await user.click(screen.getByRole('button', { name: /달란트 일괄 부여/ }));

    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(confirmSpy.mock.calls[0][0]).toContain('저장하지 않은 출석 체크가 1건');
    expect(upsertAttendance).not.toHaveBeenCalled();
    expect(grantAttendanceTalents).not.toHaveBeenCalled();
  });

  it('AP-06: 확인하면 출석을 저장한 다음 달란트를 부여하고, 한 번에 안내한다', async () => {
    const user = await renderLoaded();
    vi.spyOn(window, 'confirm').mockReturnValue(true);

    await user.click(screen.getByText('김하은'));
    await user.click(screen.getByText('이서윤'));
    await user.click(screen.getByRole('button', { name: /달란트 일괄 부여/ }));

    await waitFor(() => expect(grantAttendanceTalents).toHaveBeenCalledTimes(1));
    expect(upsertAttendance).toHaveBeenCalledTimes(1);
    expect(upsertAttendance.mock.invocationCallOrder[0]).toBeLessThan(grantAttendanceTalents.mock.invocationCallOrder[0]);
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('출석을 저장하고 2명에게 2달란트씩 부여했습니다.'));
    // 저장 안내가 따로 한 번 더 뜨지 않음
    expect(toastSuccess).toHaveBeenCalledTimes(1);

    const bar = screen.getByRole('region', { name: '출석 저장' });
    expect(within(bar).getByText('저장된 상태입니다')).toBeInTheDocument();
  });

  it('AP-07: 저장된 상태에서 출석한 학생이 없으면 서버에 요청하지 않고 안내만 한다', async () => {
    const user = await renderLoaded();
    const confirmSpy = vi.spyOn(window, 'confirm');

    await user.click(screen.getByRole('button', { name: /달란트 일괄 부여/ }));

    expect(confirmSpy).not.toHaveBeenCalled();
    expect(grantAttendanceTalents).not.toHaveBeenCalled();
    expect(toastInfo).toHaveBeenCalledWith('어린이부에 출석으로 체크된 학생이 없습니다.');
  });
});
