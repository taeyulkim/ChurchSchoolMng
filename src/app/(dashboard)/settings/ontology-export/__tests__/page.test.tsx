import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import JSZip from 'jszip';
import OntologyExportPage from '../page';
import type { OntologyPreview } from '@/lib/actions/ontology';

const isMasterAdmin = vi.fn();
const getOntologyPreview = vi.fn();
const setTeacherGender = vi.fn();
const downloadOntologyExport = vi.fn();
const saveAs = vi.fn();

vi.mock('@/lib/actions/user', () => ({ isMasterAdmin: () => isMasterAdmin() }));
vi.mock('@/lib/actions/ontology', () => ({
  getOntologyPreview: (...a: unknown[]) => getOntologyPreview(...a),
  setTeacherGender: (...a: unknown[]) => setTeacherGender(...a),
  downloadOntologyExport: (...a: unknown[]) => downloadOntologyExport(...a),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('file-saver', () => ({ saveAs: (...a: unknown[]) => saveAs(...a) }));

const preview = (overrides: Partial<OntologyPreview> = {}): OntologyPreview => ({
  year: new Date().getFullYear(),
  consent: 'N',
  counts: { students: 24, teachers: 2, orgs: 3, classes: 6, excludedInactive: 4 },
  teachers: [
    { id: 'u1', name: '이사랑', department: '어린이부', gender: 'female' },
    { id: 'u2', name: '박믿음', department: '청소년부', gender: null },
  ],
  teachersMissingGender: 1,
  issues: [
    { code: 'TEACHER_GENDER_MISSING', message: '교사 성별 없음', count: 1, refs: ['T002'] },
    { code: 'GRADE_UNKNOWN', message: '학년을 알 수 없습니다.', count: 2, refs: ['S0005', 'S0009'] },
  ],
  ...overrides,
});

describe('온톨로지 내보내기 화면', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    isMasterAdmin.mockResolvedValue(true);
    getOntologyPreview.mockResolvedValue({ success: true, data: preview() });
    setTeacherGender.mockResolvedValue({ success: true, data: { id: 'u2', gender: 'male' } });
    downloadOntologyExport.mockResolvedValue({
      success: true,
      data: { year: 2026, files: [{ name: '01_members.csv', content: 'a' }] },
    });
  });

  it('OP-01: 마스터 관리자가 아니면 접근 안내만 보이고 아무것도 불러오지 않는다', async () => {
    isMasterAdmin.mockResolvedValue(false);
    render(<OntologyExportPage />);

    expect(await screen.findByText('접근 권한이 없습니다')).toBeInTheDocument();
    expect(getOntologyPreview).not.toHaveBeenCalled();
  });

  it('OP-02: 교사별 성별 현황과 개수를 보여주고, 성별이 비어 있으면 내려받기가 막힌다', async () => {
    render(<OntologyExportPage />);

    expect(await screen.findByText('2명 중 1명이 아직 선택되지 않았습니다.')).toBeInTheDocument();
    const saram = screen.getByRole('group', { name: '이사랑 성별' });
    expect(within(saram).getByRole('button', { name: '여' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(saram).getByRole('button', { name: '남' })).toHaveAttribute('aria-pressed', 'false');

    expect(screen.getByRole('button', { name: /CSV 묶음/ })).toBeDisabled();
    expect(screen.getByText('24')).toBeInTheDocument();
    // 교사 성별은 위 목록에서 고르므로 점검 목록에는 학년 문제만 나온다
    expect(screen.getByText('학년을 알 수 없는 학생 · 2건')).toBeInTheDocument();
    expect(screen.queryByText(/교사 성별 · 1건/)).not.toBeInTheDocument();
  });

  it('OP-03: 성별을 고르면 저장하고 다시 불러오며, 모두 선택되면 내려받기가 열린다', async () => {
    const user = userEvent.setup();
    render(<OntologyExportPage />);
    await screen.findByText('2명 중 1명이 아직 선택되지 않았습니다.');

    getOntologyPreview.mockResolvedValue({
      success: true,
      data: preview({
        teachers: [
          { id: 'u1', name: '이사랑', department: '어린이부', gender: 'female' },
          { id: 'u2', name: '박믿음', department: '청소년부', gender: 'male' },
        ],
        teachersMissingGender: 0,
      }),
    });
    await user.click(within(screen.getByRole('group', { name: '박믿음 성별' })).getByRole('button', { name: '남' }));

    expect(setTeacherGender).toHaveBeenCalledWith('u2', 'male');
    expect(await screen.findByText('교사 2명 모두 선택했습니다.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: /CSV 묶음/ })).toBeEnabled());
  });

  it('OP-04: 개인정보동의는 기본 N이고, Y는 확인을 거쳐야 하며 취소하면 N으로 남는다', async () => {
    const user = userEvent.setup();
    const confirm = vi.spyOn(window, 'confirm');
    render(<OntologyExportPage />);
    await screen.findByText('2명 중 1명이 아직 선택되지 않았습니다.');

    const radios = screen.getAllByRole('radio');
    expect(radios[0]).toHaveAttribute('aria-checked', 'true');
    const callsBefore = getOntologyPreview.mock.calls.length;

    confirm.mockReturnValueOnce(false);
    await user.click(radios[1]);
    expect(radios[0]).toHaveAttribute('aria-checked', 'true');
    expect(getOntologyPreview.mock.calls.length).toBe(callsBefore);

    confirm.mockReturnValueOnce(true);
    await user.click(radios[1]);
    expect(radios[1]).toHaveAttribute('aria-checked', 'true');
    await waitFor(() => expect(getOntologyPreview).toHaveBeenLastCalledWith(expect.any(Number), 'Y'));
    confirm.mockRestore();
  });

  it('OP-05: 내려받기는 서버에서 만든 파일을 ZIP으로 묶어 저장하고, 각 파일 맨 앞에 BOM 바이트를 붙인다', async () => {
    const user = userEvent.setup();
    const added: { name: string; data: unknown }[] = [];
    const fileSpy = vi.spyOn(JSZip.prototype, 'file').mockImplementation(function (this: JSZip, name: unknown, data?: unknown) {
      if (typeof name === 'string' && data !== undefined) added.push({ name, data });
      return this;
    } as never);
    getOntologyPreview.mockResolvedValue({ success: true, data: preview({ teachersMissingGender: 0 }) });
    render(<OntologyExportPage />);

    const button = await screen.findByRole('button', { name: /CSV 묶음/ });
    await waitFor(() => expect(button).toBeEnabled());
    await user.click(button);

    await waitFor(() => expect(saveAs).toHaveBeenCalledTimes(1));
    expect(downloadOntologyExport).toHaveBeenCalledWith(expect.any(Number), 'N');
    const [blob, name] = saveAs.mock.calls[0];
    expect(blob).toBeInstanceOf(Blob);
    expect(name).toMatch(/^ontology-input_2026_\d{8}\.zip$/);

    // 한글이 깨지지 않도록: 문자열이 아니라 [EF BB BF] + UTF-8 바이트로 넣는다
    expect(added).toHaveLength(1);
    const data = added[0].data as Uint8Array;
    expect(data).toBeInstanceOf(Uint8Array);
    expect([...data.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    fileSpy.mockRestore();
  });
});
