import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ClassesPage from '../page';
import { assignStudents, deleteClassGroup, getRoster, saveClassGroup } from '@/lib/actions/roster';

vi.mock('@/lib/actions/roster', () => ({
  getRoster: vi.fn(), saveClassGroup: vi.fn(), deleteClassGroup: vi.fn(), assignStudents: vi.fn(),
}));
vi.mock('@/lib/date-kst', () => ({ getKstNow: () => new Date(2026, 11, 7, 9) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const student = (id: number, name: string, birth_date: string | null) => ({
  id, name, department: '어린이부', grade: null, birth_date, is_active: true, created_at: '2025-01-01T00:00:00Z',
});
const data = (canEdit = true) => ({
  canEdit,
  students: [student(1, '학생가', '2018-01-01'), student(2, '학생나', '2017-01-01'), student(3, '학생다', null)],
  teachers: [{ id: 'u1', name: '교사가', department: '어린이부' }],
  groups: [{
    id: 10, year: 2027, department: '어린이부', kind: 'class' as const, name: '1반', sort_order: 0,
    teachers: [{ profile_id: 'u1', name: '교사가' }],
  }],
  members: [{ student_id: 2, year: 2027, kind: 'class' as const, group_id: 10 }],
});

describe('반 편성 화면', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getRoster).mockResolvedValue({ success: true, data: data() });
    vi.mocked(assignStudents).mockResolvedValue({ success: true, data: null });
    vi.mocked(saveClassGroup).mockResolvedValue({ success: true, data: null });
    vi.mocked(deleteClassGroup).mockResolvedValue({ success: true, data: null });
  });

  it('CP-01: 12월에는 내년 어린이부를 열고 미배정 학생과 반 명단을 보여준다', async () => {
    render(<ClassesPage />);
    const unassigned = await screen.findByRole('region', { name: '배정 안 된 학생 2명' });
    expect(getRoster).toHaveBeenCalledWith('어린이부', 2027);
    expect(within(unassigned).getByText('학생가')).toBeInTheDocument();
    expect(within(unassigned).getByText('생일 없음')).toBeInTheDocument();
    const group = screen.getByRole('region', { name: '1반 1명' });
    expect(within(group).getByText('학생나')).toBeInTheDocument();
    expect(within(group).getByText('교사가')).toBeInTheDocument();
  });

  it('CP-02: 학생을 고르고 반을 누르면 배정하고 다시 불러온다', async () => {
    const user = userEvent.setup();
    render(<ClassesPage />);
    await user.click(await screen.findByRole('button', { name: '학생가 선택' }));
    await user.click(screen.getByRole('button', { name: '학생다 선택' }));
    await user.click(screen.getByRole('button', { name: '1반에 배정' }));
    expect(assignStudents).toHaveBeenCalledWith([1, 3], { groupId: 10, year: 2027, kind: 'class' });
    await waitFor(() => expect(getRoster).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole('button', { name: '1반에 배정' })).not.toBeInTheDocument();
  });

  it('CP-03: 고칠 수 없는 계정에는 추가·선택·수정 단추가 없다', async () => {
    vi.mocked(getRoster).mockResolvedValue({ success: true, data: data(false) });
    render(<ClassesPage />);
    expect(await screen.findByText('학생가')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /추가|선택|수정/ })).not.toBeInTheDocument();
  });

  it('CP-04: 불러오지 못하면 빈 명단 대신 안내와 다시 시도를 보여준다', async () => {
    vi.mocked(getRoster).mockResolvedValueOnce({ success: false, error: '오류' });
    const user = userEvent.setup();
    render(<ClassesPage />);
    await user.click(await screen.findByRole('button', { name: '다시 시도' }));
    expect(await screen.findByText('학생가')).toBeInTheDocument();
  });

  it('CP-05: 반을 추가할 때 계정 교사와 직접 적은 교사를 함께 저장한다', async () => {
    const user = userEvent.setup();
    render(<ClassesPage />);
    await user.click(await screen.findByRole('button', { name: '분반 추가' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('이름'), '2반');
    await user.click(within(dialog).getByRole('checkbox', { name: '교사가' }));
    await user.type(within(dialog).getByLabelText(/계정이 없는 교사/), '교사나, 교사다');
    await user.click(within(dialog).getByRole('button', { name: '저장' }));
    expect(saveClassGroup).toHaveBeenCalledWith({
      id: undefined, department: '어린이부', year: 2027, kind: 'class', name: '2반',
      teachers: [{ profile_id: 'u1', name: '교사가' }, { profile_id: null, name: '교사나' }, { profile_id: null, name: '교사다' }],
    });
  });

  it('CP-06: 저장에 실패하면 입력 창을 닫지 않는다', async () => {
    vi.mocked(saveClassGroup).mockResolvedValue({ success: false, error: '같은 이름의 반이 있습니다.' });
    const user = userEvent.setup();
    render(<ClassesPage />);
    await user.click(await screen.findByRole('button', { name: '분반 추가' }));
    await user.type(await screen.findByLabelText('이름'), '1반');
    await user.click(screen.getByRole('button', { name: '저장' }));
    expect(await screen.findByText('같은 이름의 반이 있습니다.')).toBeInTheDocument();
    expect(screen.getByLabelText('이름')).toHaveValue('1반');
  });

  it('CP-07: 반 삭제는 확인한 뒤에만 한다', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    const user = userEvent.setup();
    render(<ClassesPage />);
    await user.click(await screen.findByRole('button', { name: '1반 수정' }));
    await user.click(await screen.findByRole('button', { name: '삭제' }));
    expect(deleteClassGroup).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: '삭제' }));
    expect(deleteClassGroup).toHaveBeenCalledWith(10);
    confirm.mockRestore();
  });
});
