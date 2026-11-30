import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { AttendanceSegmentsCard } from '../attendance-segments-card';
import { RetentionCard } from '../retention-card';
import { TalentCategoryCard } from '../talent-category-card';
import { AttendanceTrendCard } from '../attendance-trend-card';
import type { DepartmentTalentCategories, DepartmentTrend } from '@/lib/actions/analytics';

describe('AttendanceSegmentsCard', () => {
  it('IC-01: 부서별 유형 수와 8주 전 대비 변화를 보여준다', () => {
    render(
      <AttendanceSegmentsCard
        segments={[
          { department: '어린이부', current: { steady: 10, irregular: 4, fading: 2, lost: 1 }, previous: { steady: 12, irregular: 3, fading: 1, lost: 0 }, unclassified: 2 },
          { department: '청소년부', current: { steady: 0, irregular: 0, fading: 0, lost: 0 }, previous: { steady: 0, irregular: 0, fading: 0, lost: 0 }, unclassified: 0 },
        ]}
      />
    );
    const card = screen.getByRole('region', { name: '부서별 출석 유형' });
    expect(within(card).getByText('17명 (기록 부족 2명 제외)')).toBeInTheDocument();
    expect(within(card).getByText('꾸준 10 · 간헐 4 · 뜸해짐 2 · 장기결석 1')).toBeInTheDocument();
    expect(within(card).getByText('8주 전보다 꾸준 -2명 · 뜸해짐·장기결석 +2명')).toBeInTheDocument();
    expect(within(card).getByText('최근 8주 출석 기록이 부족합니다.')).toBeInTheDocument();
  });
});

describe('RetentionCard', () => {
  it('IC-02: 등록 월별 정착률을 비율과 인원으로 보여주고, 아직 판단할 수 없는 칸은 —로 둔다', () => {
    render(
      <RetentionCard
        cohorts={[
          { month: '2026-11', label: '11월', total: 2, milestones: [{ weeks: 4, measured: 0, retained: 0 }, { weeks: 8, measured: 0, retained: 0 }, { weeks: 12, measured: 0, retained: 0 }] },
          { month: '2026-08', label: '8월', total: 4, milestones: [{ weeks: 4, measured: 4, retained: 3 }, { weeks: 8, measured: 4, retained: 1 }, { weeks: 12, measured: 4, retained: 1 }] },
        ]}
      />
    );
    const rows = screen.getAllByRole('row');
    expect(within(rows[1]).getAllByText('—')).toHaveLength(3);
    expect(within(rows[2]).getByText('75%')).toBeInTheDocument();
    expect(within(rows[2]).getByText('3/4명')).toBeInTheDocument();
    expect(within(rows[2]).getAllByText('25%')).toHaveLength(2);
  });

  it('IC-03: 새 친구가 없으면 안내 문구를 보여준다', () => {
    render(<RetentionCard cohorts={[]} />);
    expect(screen.getByText('최근 6개월 동안 등록한 새 친구가 없습니다.')).toBeInTheDocument();
  });
});

describe('TalentCategoryCard', () => {
  it('IC-04: 부서별 평균과 항목별 1명당 달란트를 보여주고, 기록 없는 주를 구분한다', () => {
    const parts = [
      { category: 'attendance', label: '출석', value: 2 },
      { category: 'verse', label: '암송', value: 0.5 },
      { category: 'evangelism', label: '전도', value: 0 },
    ];
    const departments: DepartmentTalentCategories[] = [
      {
        department: '유치부',
        weeks: [
          { label: '11/24', total: null, parts: [] },
          { label: '12/1', total: 2.5, parts },
        ],
        average: parts,
        averageTotal: 2.5,
      },
    ];
    render(<TalentCategoryCard departments={departments} />);

    expect(screen.getByText('평균 2.5개')).toBeInTheDocument();
    expect(screen.getByText('출석 2 · 암송 0.5')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: '11/24 주: 출석 기록 없음' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: '12/1 주: 출석 2, 암송 0.5' })).toBeInTheDocument();
  });
});

describe('AttendanceTrendCard', () => {
  const trend = (department: DepartmentTrend['department'], last: DepartmentTrend['points'][number], baseline: number | null = 80): DepartmentTrend => ({
    department,
    baseline,
    points: [
      { label: '11/17', value: 80, band: { low: 60, high: 95 }, flag: null },
      { label: '11/24', value: null },
      last,
    ],
  });

  it('IC-05: 부서마다 가장 최근 주가 평소 범위 안인지 한 줄로 알려준다', () => {
    render(
      <AttendanceTrendCard
        trends={[
          trend('유치부', { label: '12/1', value: 40, band: { low: 60, high: 95 }, flag: 'low' }),
          trend('어린이부', { label: '12/1', value: 75, band: { low: 60, high: 95 }, flag: null }),
          trend('청소년부', { label: '12/1', value: null }, null),
        ]}
      />
    );
    expect(screen.getByText('12/1 주 평소보다 낮음 · 평소 80%')).toBeInTheDocument();
    expect(screen.getByText('12/1 주 평소 범위 안 · 평소 80%')).toBeInTheDocument();
    // 청소년부: 마지막 주 기록 없음 → 그 전 기록 있는 주(11/17) 기준
    expect(screen.getByText('11/17 주 평소 범위 안')).toBeInTheDocument();
  });
});
