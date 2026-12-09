import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as XLSX from 'xlsx';
import AnnualPlanPage from '../page';
import { applyAnnualPlan, getAnnualPlan } from '@/lib/actions/annual-plan';
import { EVENT_HEADERS, WEEKLY_HEADERS, type WeeklyPlanInput } from '@/lib/annual-plan';

vi.mock('@/lib/actions/annual-plan', () => ({ getAnnualPlan: vi.fn(), applyAnnualPlan: vi.fn() }));
vi.mock('@/lib/date-kst', () => ({ getKstNow: () => new Date(2026, 11, 9, 9) }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const saved = (date: string, title: string): WeeklyPlanInput => ({
  plan_date: date, start_time: '11:00', end_time: '12:30', season: null, sermon_title: title,
  scripture: null, memory_verse: null, level: null, material: null, note: null,
});
const xlsxFile = (weekly: unknown[][], events: unknown[][] = []) => {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([[...WEEKLY_HEADERS], ...weekly]), '주별 교육');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([[...EVENT_HEADERS], ...events]), '행사');
  return new File([XLSX.write(wb, { type: 'array', bookType: 'xlsx' })], '계획.xlsx');
};

describe('연간 교육계획 화면', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getAnnualPlan).mockResolvedValue({
      success: true,
      data: { canManage: true, current: { weekly: [saved('2027-01-10', '옛 제목'), saved('2027-01-17', '빠진 주')], events: [] } },
    });
    vi.mocked(applyAnnualPlan).mockResolvedValue({ success: true, data: { saved: 2, removed: 1 } });
  });

  async function upload() {
    const user = userEvent.setup();
    render(<AnnualPlanPage />);
    await user.upload(await screen.findByLabelText('엑셀 파일 선택'), xlsxFile(
      [['2027-01-03', '', '', '', '새 주'], ['2027-01-10', '', '', '', '새 제목'], ['2027-04-12', '', '', '', '월요일']],
      [['2027-02-20', '2027-02-21', '', '', '성경학교']],
    ));
    return user;
  }

  it('PP-01: 12월에는 내년 어린이부 계획을 열고 양식을 내려받을 수 있다', async () => {
    render(<AnnualPlanPage />);
    expect(await screen.findByRole('button', { name: '양식 내려받기' })).toBeInTheDocument();
    expect(getAnnualPlan).toHaveBeenCalledWith('어린이부', 2027);
  });

  it('PP-02: 파일을 올리면 건수, 오류 행, 바뀐 값, 파일에 없는 항목을 보여준다', async () => {
    await upload();
    expect(await screen.findByText('새로 등록 2건 · 바뀜 1건 · 그대로 0건 · 오류 1건')).toBeInTheDocument();
    expect(screen.getByText('주별 교육 4행: 날짜가 주일이 아닙니다 (2027-04-12 월)')).toBeInTheDocument();
    const changed = screen.getByRole('region', { name: '바뀜' });
    expect(within(changed).getByText('옛 제목')).toBeInTheDocument();
    expect(within(changed).getByText('새 제목')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: '1/17 빠진 주 지우기' })).not.toBeChecked();
  });

  it('PP-03: 등록하면 새로 등록·바뀜만 보내고, 체크한 항목만 지운다', async () => {
    const user = await upload();
    await user.click(await screen.findByRole('checkbox', { name: '1/17 빠진 주 지우기' }));
    await user.click(screen.getByRole('button', { name: /오류를 뺀 3건 등록/ }));
    const sent = vi.mocked(applyAnnualPlan).mock.calls[0][0];
    expect(sent.weekly.map((w) => w.plan_date)).toEqual(['2027-01-03', '2027-01-10']);
    expect(sent.events.map((e) => e.title)).toEqual(['성경학교']);
    expect(sent.remove).toEqual([{ kind: 'weekly', key: '2027-01-17' }]);
    expect(getAnnualPlan).toHaveBeenCalledTimes(2);
  });

  it('PP-04: 관리자가 아니면 올리기 대신 안내만 보인다', async () => {
    vi.mocked(getAnnualPlan).mockResolvedValue({ success: true, data: { canManage: false, current: { weekly: [], events: [] } } });
    render(<AnnualPlanPage />);
    expect(await screen.findByText(/관리자와 마스터 관리자만/)).toBeInTheDocument();
    expect(screen.queryByLabelText('엑셀 파일 선택')).not.toBeInTheDocument();
  });

  it('PP-05: 등록에 실패하면 미리보기가 그대로 남는다', async () => {
    vi.mocked(applyAnnualPlan).mockResolvedValue({ success: false, error: '오류' });
    const user = await upload();
    await user.click(await screen.findByRole('button', { name: /3건 등록/ }));
    expect(await screen.findByText('새로 등록 2건 · 바뀜 1건 · 그대로 0건 · 오류 1건')).toBeInTheDocument();
  });
});
