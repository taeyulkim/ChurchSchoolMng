import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import StudentsPage from '../page';

vi.mock('@/lib/actions/student', () => ({
  getStudents: vi.fn().mockResolvedValue({
    success: true,
    data: [
      {
        id: 1, name: '김하은', department: '어린이부', gender: 'female', school: '새소망초', grade: '3학년',
        birth_date: '2017-03-01', parent_name: null, parent_contact: null, total_talents: 12, photo_path: null, qr_token: 't1',
      },
    ],
  }),
  deactivateStudent: vi.fn(),
  getStudentPhotoUrls: vi.fn().mockResolvedValue({ success: true, data: {} }),
  bulkDeactivateStudents: vi.fn(),
  getInactiveStudents: vi.fn().mockResolvedValue({ success: true, data: [] }),
  reactivateStudent: vi.fn(),
  deleteStudentPermanently: vi.fn(),
  bulkDeleteStudentsPermanently: vi.fn(),
}));
vi.mock('@/lib/actions/user', () => ({ isMasterAdmin: vi.fn().mockResolvedValue(false) }));
vi.mock('@/lib/student-id-card', () => ({ renderStudentIdCard: vi.fn() }));
vi.mock('jszip', () => ({ default: vi.fn() }));
vi.mock('file-saver', () => ({ saveAs: vi.fn() }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/components/student/student-form', () => ({ StudentForm: () => null }));
vi.mock('@/components/student/bulk-upload-dialog', () => ({ BulkUploadDialog: () => null }));
vi.mock('@/components/student/qr-dialog', () => ({
  QrDialog: ({ student }: { student: { name: string } | null }) => (student ? <p>QR:{student.name}</p> : null),
}));

describe('StudentsPage (휴대폰 화면 개선)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('SP-01: 학생 카드를 누르면 상세 보기가 열린다', async () => {
    const user = userEvent.setup();
    render(<StudentsPage />);

    await user.click(await screen.findByRole('button', { name: '김하은 상세 보기' }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('학생 상세 정보')).toBeInTheDocument();
  });

  it('SP-02: 카드 안 QR 버튼은 상세 보기 대신 QR만 연다 (클릭이 카드로 번지지 않음)', async () => {
    const user = userEvent.setup();
    render(<StudentsPage />);

    await user.click(await screen.findByRole('button', { name: '김하은 QR 코드 보기' }));

    expect(await screen.findByText('QR:김하은')).toBeInTheDocument();
    expect(screen.queryByText('학생 상세 정보')).not.toBeInTheDocument();
  });

  it('SP-03: 카드의 아이콘 버튼은 40px 크기이고 화면 낭독용 이름이 있다', async () => {
    render(<StudentsPage />);

    const qr = await screen.findByRole('button', { name: '김하은 QR 코드 보기' });
    const menu = screen.getByRole('button', { name: '김하은 메뉴' });
    expect(qr.className).toContain('h-10');
    expect(qr.className).toContain('w-10');
    expect(menu.className).toContain('h-10');
    expect(menu.className).toContain('w-10');
  });

  it('SP-04: 더보기 메뉴에 엑셀·학생증·비활성 학생 기능이 모여 있다', async () => {
    const user = userEvent.setup();
    render(<StudentsPage />);
    await screen.findByRole('button', { name: '김하은 상세 보기' });

    await user.click(screen.getByRole('button', { name: '더보기' }));

    const menu = await screen.findByRole('menu');
    ['엑셀 다운로드', '엑셀 일괄 업로드', '학생증 다운로드', '비활성 학생'].forEach((label) => {
      expect(within(menu).getByRole('menuitem', { name: new RegExp(label) })).toBeInTheDocument();
    });
  });
});
