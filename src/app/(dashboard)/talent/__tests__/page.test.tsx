import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import TalentPage from '../page';
import type { Database } from '@/lib/supabase/database.types';

type StudentRow = Database['public']['Tables']['students']['Row'];

const getStudents = vi.fn();
const getAttendanceByDate = vi.fn();
const getTalentHistory = vi.fn();

vi.mock('@/lib/actions/student', () => ({ getStudents: () => getStudents() }));
vi.mock('@/lib/actions/attendance', () => ({ getAttendanceByDate: (d: string) => getAttendanceByDate(d) }));
vi.mock('@/lib/actions/user', () => ({ isMasterAdmin: vi.fn().mockResolvedValue(false) }));
vi.mock('@/lib/actions/talent', () => ({
  getTalentRules: vi.fn().mockResolvedValue({ success: true, data: [] }),
  getTalentHistory: (f: unknown) => getTalentHistory(f),
  resetAllTalents: vi.fn(),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/components/talent/talent-qr-scan-dialog', () => ({ TalentQrScanDialog: () => null }));
vi.mock('@/components/talent/talent-bulk-grant-dialog', () => ({ TalentBulkGrantDialog: () => null }));
vi.mock('@/components/talent/talent-passbook-dialog', () => ({
  TalentPassbookDialog: ({
    student,
    focusPassbook,
    onClose,
    onChanged,
  }: {
    student: StudentRow | null;
    focusPassbook?: boolean;
    onClose: () => void;
    onChanged: () => void;
  }) =>
    student ? (
      <div data-testid="passbook" data-focus={String(!!focusPassbook)}>
        <button onClick={onChanged}>통장-갱신</button>
        <button onClick={onClose}>통장-닫기</button>
      </div>
    ) : null,
}));

function student(id: number, name: string, total: number): StudentRow {
  return { id, name, department: '어린이부', school: null, grade: null, total_talents: total } as StudentRow;
}

describe('TalentPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Element.prototype.scrollIntoView = vi.fn();
    getTalentHistory.mockResolvedValue({ success: true, data: [] });
    getStudents.mockResolvedValue({
      success: true,
      data: [student(1, '김하은', 10), student(2, '박준서', 4), student(3, '이서윤', 0)],
    });
    getAttendanceByDate.mockResolvedValue({
      success: true,
      data: [
        { id: 1, student_id: 1, attendance_date: '2026-11-15', is_present: true },
        { id: 2, student_id: 2, attendance_date: '2026-11-15', is_present: false },
        { id: 3, student_id: 3, attendance_date: '2026-11-15', is_present: true },
      ],
    });
  });

  it('P-01: 오늘 출석자만 체크하면 출석 처리된 학생만 목록에 남는다', async () => {
    const user = userEvent.setup();
    render(<TalentPage />);

    await screen.findByText('박준서');
    expect(getAttendanceByDate).toHaveBeenCalledWith(expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/));
    expect(screen.getByText('(2명)')).toBeInTheDocument();

    await user.click(screen.getByRole('checkbox', { name: /오늘 출석자만/ }));

    await waitFor(() => expect(screen.queryByText('박준서')).not.toBeInTheDocument());
    expect(screen.getByText('김하은')).toBeInTheDocument();
    expect(screen.getByText('이서윤')).toBeInTheDocument();
  });

  it('P-02: 오늘 출석 기록이 없으면 안내 문구를 보여준다', async () => {
    getAttendanceByDate.mockResolvedValue({ success: true, data: [] });
    const user = userEvent.setup();
    render(<TalentPage />);

    await screen.findByText('박준서');
    await user.click(screen.getByRole('checkbox', { name: /오늘 출석자만/ }));

    expect(await screen.findByText(/오늘 출석 기록이 없습니다/)).toBeInTheDocument();
  });

  it('P-03: 부여/사용 후 목록을 다시 불러오는 동안에도 목록이 사라지지 않고 같은 카드가 갱신된다', async () => {
    const user = userEvent.setup();
    const { container } = render(<TalentPage />);

    await screen.findByText('박준서');
    const cardBefore = document.getElementById('talent-card-2');
    expect(cardBefore).not.toBeNull();

    // 다시 불러오는 요청을 일부러 지연시킵니다.
    let resolveReload: (v: unknown) => void = () => {};
    getStudents.mockReturnValueOnce(new Promise((resolve) => { resolveReload = resolve; }));

    await user.click(within(cardBefore!).getByRole('button', { name: /부여/ }));
    await user.click(await screen.findByText('통장-갱신'));

    // 로딩 중에도 카드가 그대로 있고, 목록이 스피너로 바뀌지 않는다.
    expect(document.getElementById('talent-card-2')).toBe(cardBefore);
    expect(container.querySelector('.animate-spin')).toBeNull();

    resolveReload({
      success: true,
      data: [student(1, '김하은', 10), student(2, '박준서', 9), student(3, '이서윤', 0)],
    });

    await waitFor(() => expect(within(document.getElementById('talent-card-2')!).getByText('9')).toBeInTheDocument());
    expect(document.getElementById('talent-card-2')).toBe(cardBefore);
  });

  it('P-04: 통장 창을 닫으면 방금 작업한 학생 카드가 강조되고 그 위치로 이동한다', async () => {
    const user = userEvent.setup();
    render(<TalentPage />);

    await screen.findByText('이서윤');
    const card = document.getElementById('talent-card-3')!;

    await user.click(within(card).getByRole('button', { name: /사용/ }));
    await user.click(await screen.findByText('통장-닫기'));

    await waitFor(() => expect(Element.prototype.scrollIntoView).toHaveBeenCalled());
    expect(document.getElementById('talent-card-3')!.className).toContain('ring-2');
    expect(document.getElementById('talent-card-1')!.className).not.toContain('ring-2');
  });

  it('P-05: 카드의 통장 버튼은 통장 표 위치로 바로 열고, 부여 버튼은 입력부부터 연다', async () => {
    const user = userEvent.setup();
    render(<TalentPage />);
    await screen.findByText('김하은');

    await user.click(screen.getByRole('button', { name: '김하은 달란트 통장 보기' }));
    expect(screen.getByTestId('passbook').getAttribute('data-focus')).toBe('true');
    await user.click(screen.getByText('통장-닫기'));

    const card = document.getElementById('talent-card-1')!;
    await user.click(within(card).getByRole('button', { name: /^부여$/ }));
    expect(screen.getByTestId('passbook').getAttribute('data-focus')).toBe('false');
  });

  it('P-06: 카드에 오늘 받은 달란트를 보여준다 (사용은 빼고, 정정은 차감)', async () => {
    getTalentHistory.mockResolvedValue({
      success: true,
      data: [
        { id: 1, student_id: 1, type: 'grant', amount: 2, category: 'attendance', corrects_id: null },
        { id: 2, student_id: 1, type: 'grant', amount: 5, category: 'evangelism', corrects_id: null },
        { id: 3, student_id: 1, type: 'deduct', amount: 5, category: 'evangelism', corrects_id: 2 },
        { id: 4, student_id: 1, type: 'deduct', amount: 3, category: 'use', corrects_id: null },
        { id: 5, student_id: 3, type: 'grant', amount: 1, category: 'verse', corrects_id: null },
      ],
    });
    render(<TalentPage />);
    await screen.findByText('김하은');

    expect(getTalentHistory).toHaveBeenCalledWith({ startDate: expect.stringMatching(/T15:00:00\.000Z$/) });
    expect(within(document.getElementById('talent-card-1')!).getByText('· 오늘 +2')).toBeInTheDocument();
    expect(within(document.getElementById('talent-card-3')!).getByText('· 오늘 +1')).toBeInTheDocument();
    expect(within(document.getElementById('talent-card-2')!).queryByText(/오늘/)).not.toBeInTheDocument();
  });
});
