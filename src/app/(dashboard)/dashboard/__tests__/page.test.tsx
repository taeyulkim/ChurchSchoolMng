import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { addDays, format } from 'date-fns';
import { getKstNow } from '@/lib/date-kst';
import DashboardPage from '../page';

const getNewStudentCountThisMonth = vi.fn();
const getWeeklyTalentSum = vi.fn();
const getCurrentProfile = vi.fn();
const getTodayAttendanceByDepartment = vi.fn();
const getScheduleItems = vi.fn();

vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));
vi.mock('@/lib/actions/student', () => ({
  getStudentCount: vi.fn().mockResolvedValue(42),
  getNewStudentCountThisMonth: () => getNewStudentCountThisMonth(),
}));
vi.mock('@/lib/actions/attendance', () => ({ getTodayAttendanceByDepartment: () => getTodayAttendanceByDepartment() }));
vi.mock('@/lib/actions/talent', () => ({ getWeeklyTalentSum: () => getWeeklyTalentSum() }));
vi.mock('@/lib/actions/schedule', () => ({ getScheduleItems: (d: unknown) => getScheduleItems(d) }));
vi.mock('@/lib/actions/user', () => ({ getCurrentProfile: () => getCurrentProfile() }));
vi.mock('@/lib/actions/activity', () => ({ getRecentActivities: vi.fn().mockResolvedValue([]) }));
vi.mock('@/lib/actions/analytics', () => ({
  getDepartmentAttendanceRateTrend: vi.fn().mockResolvedValue([]),
  getTalentRanking: vi.fn().mockResolvedValue([]),
  getDepartmentTalentByCategory: vi.fn().mockResolvedValue([]),
  getNewStudentRetention: vi.fn().mockResolvedValue([]),
  getStudentAttendanceInsights: vi.fn().mockResolvedValue({ absentees: [], segments: [] }),
}));

async function renderDashboard() {
  render(await DashboardPage());
}

describe('DashboardPage 상단 통계', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getCurrentProfile.mockResolvedValue({ success: true, data: { name: '김민지', department: '어린이부' } });
    getNewStudentCountThisMonth.mockResolvedValue(3);
    getWeeklyTalentSum.mockResolvedValue(128);
    getTodayAttendanceByDepartment.mockResolvedValue([]);
    getScheduleItems.mockResolvedValue({ success: true, data: [] });
  });

  it('DB-01: 인사말에 로그인한 교사 이름을 보여준다 (고정 문구 "관리자" 아님)', async () => {
    await renderDashboard();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('김민지');
    expect(screen.getByRole('heading', { level: 1 }).textContent).not.toContain('관리자');
  });

  it('DB-02: 이번 달 신규 등록 수는 실제 값으로 보여준다 (고정값 +5 아님)', async () => {
    await renderDashboard();
    expect(screen.getByText('+3')).toBeInTheDocument();
    expect(screen.getByText('이번 달 신규 등록')).toBeInTheDocument();
    expect(screen.queryByText('+5')).not.toBeInTheDocument();
  });

  it('DB-03: 달란트 합계를 불러오지 못하면 가짜 숫자 대신 "-"를 보여준다', async () => {
    getWeeklyTalentSum.mockResolvedValue(null);
    getNewStudentCountThisMonth.mockResolvedValue(null);
    await renderDashboard();

    expect(screen.getByText('-')).toBeInTheDocument();
    expect(screen.getByText('불러오지 못했습니다')).toBeInTheDocument();
    expect(screen.queryByText('2,450')).not.toBeInTheDocument();
    expect(screen.queryByText('이번 달 신규 등록')).not.toBeInTheDocument();
  });

  it('DB-04: 이름이 없으면 "선생님"으로 부른다', async () => {
    getCurrentProfile.mockResolvedValue({ success: false });
    await renderDashboard();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('선생님');
  });
});

describe('DashboardPage 오늘 카드', () => {
  // 한국 날짜 기준 오늘에서 n일 뒤 (일정 데이터와 같은 'YYYY-MM-DD' 형식)
  const dayOffset = (n: number) => format(addDays(getKstNow(), n), 'yyyy-MM-dd');
  const event = (id: string, title: string, n: number) => ({
    id, title, event_date: dayOffset(n), end_date: null, location: null, type: 'meeting', department: '어린이부', isBirthday: false,
  });
  const birthday = (id: string, title: string, n: number) => ({
    id, title, event_date: dayOffset(n), end_date: null, location: null, type: 'birthday', department: '어린이부', isBirthday: true,
  });

  beforeEach(() => {
    vi.clearAllMocks();
    getCurrentProfile.mockResolvedValue({ success: true, data: { name: '김민지', department: '어린이부' } });
    getNewStudentCountThisMonth.mockResolvedValue(0);
    getWeeklyTalentSum.mockResolvedValue(0);
    getTodayAttendanceByDepartment.mockResolvedValue([
      { department: '유치부', total: 10, present: 9, rate: 90 },
      { department: '어린이부', total: 24, present: 12, rate: 50 },
      { department: '청소년부', total: 20, present: 15, rate: 75 },
    ]);
    getScheduleItems.mockResolvedValue({
      success: true,
      data: [
        birthday('b1', '김하은 학생 생일 🎂', 0),
        birthday('b2', '박준서 학생 생일 🎂', 2),
        event('e1', '주일 예배', 0),
        event('e2', '교사 회의', 3),
        event('e3', '겨울 수련회', 10),
      ],
    });
  });

  it('TD-01: 인사말 바로 아래에 오늘 카드가 있고, 내 부서 출석과 바로가기가 보인다', async () => {
    render(await DashboardPage());

    const today = screen.getByRole('region', { name: '오늘' });
    const heading = screen.getByRole('heading', { level: 1 });
    // 문서 순서: 인사말 → 오늘 카드 → 나머지
    expect(heading.compareDocumentPosition(today) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(today.compareDocumentPosition(screen.getByText('총 학생 수')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    expect(within(today).getByText('어린이부 출석')).toBeInTheDocument();
    expect(within(today).getByText('(50%)')).toBeInTheDocument();
    expect(within(today).getByRole('link', { name: /출석 체크하러 가기/ }).getAttribute('href')).toBe('/attendance');
  });

  it('TD-02: 오늘 생일인 사람만 보여준다', async () => {
    render(await DashboardPage());
    const today = screen.getByRole('region', { name: '오늘' });

    expect(within(today).getByText('김하은 학생')).toBeInTheDocument();
    expect(within(today).queryByText(/박준서/)).not.toBeInTheDocument();
  });

  it('TD-03: 앞으로 7일 일정만 보여주고 오늘 일정은 "오늘"로 표시한다 (생일 제외)', async () => {
    render(await DashboardPage());
    const today = screen.getByRole('region', { name: '오늘' });

    const items = within(today).getAllByRole('listitem').map((li) => li.textContent);
    expect(items).toContain('오늘주일 예배');
    expect(items.some((t) => t?.includes('교사 회의'))).toBe(true);
    expect(items.some((t) => t?.includes('겨울 수련회'))).toBe(false);
  });

  it('TD-04: 내 부서가 없으면 전체 출석을, 생일·일정이 없으면 안내 문구를 보여준다', async () => {
    getCurrentProfile.mockResolvedValue({ success: true, data: { name: '관리', department: null } });
    getScheduleItems.mockResolvedValue({ success: true, data: [] });
    render(await DashboardPage());
    const today = screen.getByRole('region', { name: '오늘' });

    expect(within(today).getByText('전체 출석')).toBeInTheDocument();
    expect(within(today).getByText('오늘 생일인 사람이 없습니다.')).toBeInTheDocument();
    expect(within(today).getByText('예정된 일정이 없습니다.')).toBeInTheDocument();
  });
});
