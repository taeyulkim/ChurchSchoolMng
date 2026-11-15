import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TalentBulkGrantDialog } from '../talent-bulk-grant-dialog';
import { DEFAULT_TALENT_RULES } from '@/lib/talent-categories';
import type { Database } from '@/lib/supabase/database.types';

const grantTalentToMany = vi.fn();

vi.mock('@/lib/actions/talent', () => ({
  grantTalentToMany: (...args: unknown[]) => grantTalentToMany(...args),
  grantTalentsBatch: vi.fn(),
  correctTalentTransaction: vi.fn(),
  createTalentTransaction: vi.fn(),
  getTalentHistory: vi.fn(),
}));

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

type StudentRow = Database['public']['Tables']['students']['Row'];

function student(id: number, name: string, department: StudentRow['department'], total = 0): StudentRow {
  return { id, name, department, total_talents: total } as StudentRow;
}

const STUDENTS = [
  student(1, '김하은', '어린이부', 10),
  student(2, '박준서', '어린이부', 4),
  student(3, '이서윤', '어린이부', 0),
  student(4, '최유진', '청소년부', 7),
];

function setup(overrides: Partial<React.ComponentProps<typeof TalentBulkGrantDialog>> = {}) {
  const onDone = vi.fn();
  const onOpenChange = vi.fn();
  render(
    <TalentBulkGrantDialog
      open
      onOpenChange={onOpenChange}
      students={STUDENTS}
      rules={DEFAULT_TALENT_RULES}
      presentIds={new Set([1, 3])}
      initialDepartment="어린이부"
      initialOnlyPresent={false}
      onDone={onDone}
      {...overrides}
    />
  );
  return { onDone, onOpenChange };
}

describe('TalentBulkGrantDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    grantTalentToMany.mockResolvedValue({ success: true, data: { count: 2, perStudent: 5 } });
  });

  it('B-01: 항목에서 출석은 제외되고 암송/전도/성경책/생일/기타만 보인다', () => {
    setup();

    ['암송', '전도', '성경책', '생일', '기타'].forEach((label) => {
      expect(screen.getByRole('button', { name: new RegExp(`^${label}`) })).toBeInTheDocument();
    });
    expect(screen.queryByRole('button', { name: /^출석/ })).not.toBeInTheDocument();
  });

  it('B-02: 항목과 학생을 고르기 전에는 부여 버튼이 비활성화되어 있다', async () => {
    const user = userEvent.setup();
    setup();

    const submit = screen.getByRole('button', { name: '부여하기' });
    expect(submit).toBeDisabled();

    await user.click(screen.getByRole('button', { name: /^전도/ }));
    expect(screen.getByRole('button', { name: '부여하기' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: /김하은/ }));
    expect(screen.getByRole('button', { name: '1명에게 부여하기' })).toBeEnabled();
  });

  it('B-03: 선택한 부서의 학생만 보이고, 고른 학생 전원에게 선택한 항목으로 부여한다', async () => {
    const user = userEvent.setup();
    const { onDone, onOpenChange } = setup();

    expect(screen.queryByText('최유진')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^전도/ }));
    await user.click(screen.getByRole('button', { name: /김하은/ }));
    await user.click(screen.getByRole('button', { name: /이서윤/ }));

    expect(screen.getByText(/전도 \+5 × 2명/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '2명에게 부여하기' }));

    await waitFor(() => expect(grantTalentToMany).toHaveBeenCalledTimes(1));
    expect(grantTalentToMany).toHaveBeenCalledWith([1, 3], { category: 'evangelism' });
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('B-04: 전체 선택을 누르면 목록의 모든 학생이 선택된다', async () => {
    const user = userEvent.setup();
    setup();

    await user.click(screen.getByRole('button', { name: /^암송/ }));
    await user.click(screen.getByRole('button', { name: /전체 선택/ }));

    expect(screen.getByRole('button', { name: '3명에게 부여하기' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: '3명에게 부여하기' }));

    await waitFor(() => expect(grantTalentToMany).toHaveBeenCalledWith([1, 2, 3], { category: 'verse' }));
  });

  it('B-05: 오늘 출석자만 켜 두면 출석한 학생만 목록에 나온다', () => {
    setup({ initialOnlyPresent: true });

    expect(screen.getByText('김하은')).toBeInTheDocument();
    expect(screen.getByText('이서윤')).toBeInTheDocument();
    expect(screen.queryByText('박준서')).not.toBeInTheDocument();
  });

  it('B-06: 기타는 수량이 있어야 부여할 수 있고 수량/사유를 함께 보낸다', async () => {
    const user = userEvent.setup();
    setup();

    await user.click(screen.getByRole('button', { name: /^기타/ }));
    await user.click(screen.getByRole('button', { name: /박준서/ }));
    expect(screen.getByRole('button', { name: '1명에게 부여하기' })).toBeDisabled();

    await user.type(screen.getByPlaceholderText('수량'), '3');
    await user.type(screen.getByPlaceholderText(/사유/), '특송 참여');
    await user.click(screen.getByRole('button', { name: '1명에게 부여하기' }));

    await waitFor(() =>
      expect(grantTalentToMany).toHaveBeenCalledWith([2], { category: 'other', amount: 3, memo: '특송 참여' })
    );
  });

  it('B-07: 부여에 실패하면 창을 닫지 않고 목록 갱신도 하지 않는다', async () => {
    grantTalentToMany.mockResolvedValue({ success: false, error: '실패' });
    const user = userEvent.setup();
    const { onDone, onOpenChange } = setup();

    await user.click(screen.getByRole('button', { name: /^생일/ }));
    await user.click(screen.getByRole('button', { name: /김하은/ }));
    await user.click(screen.getByRole('button', { name: '1명에게 부여하기' }));

    await waitFor(() => expect(grantTalentToMany).toHaveBeenCalled());
    expect(onDone).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
    expect(within(document.body).getByText('달란트 일괄 부여')).toBeInTheDocument();
  });
});
