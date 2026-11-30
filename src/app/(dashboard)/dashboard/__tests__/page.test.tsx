import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import DashboardPage from '../page';

const getNewStudentCountThisMonth = vi.fn();
const getWeeklyTalentSum = vi.fn();
const getCurrentProfile = vi.fn();

vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));
vi.mock('@/lib/actions/student', () => ({
  getStudentCount: vi.fn().mockResolvedValue(42),
  getNewStudentCountThisMonth: () => getNewStudentCountThisMonth(),
}));
vi.mock('@/lib/actions/attendance', () => ({ getTodayAttendanceByDepartment: vi.fn().mockResolvedValue([]) }));
vi.mock('@/lib/actions/talent', () => ({ getWeeklyTalentSum: () => getWeeklyTalentSum() }));
vi.mock('@/lib/actions/schedule', () => ({ getScheduleItems: vi.fn().mockResolvedValue({ success: true, data: [] }) }));
vi.mock('@/lib/actions/user', () => ({ getCurrentProfile: () => getCurrentProfile() }));
vi.mock('@/lib/actions/activity', () => ({ getRecentActivities: vi.fn().mockResolvedValue([]) }));
vi.mock('@/lib/actions/analytics', () => ({
  getDepartmentAttendanceRateTrend: vi.fn().mockResolvedValue([]),
  getTopTalentStudents: vi.fn().mockResolvedValue([]),
  getDepartmentTalentPerAttendeeTrend: vi.fn().mockResolvedValue([]),
  getFrequentAbsentees: vi.fn().mockResolvedValue([]),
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
