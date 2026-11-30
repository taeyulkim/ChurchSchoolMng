import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { AbsenteeCard } from '../absentee-card';
import type { FrequentAbsentee } from '@/lib/actions/analytics';

const absentee = (partial: Partial<FrequentAbsentee>): FrequentAbsentee => ({
  id: 1,
  name: '김하은',
  department: '어린이부',
  absentWeeks: 3,
  recordedWeeks: 4,
  streak: 3,
  baselineRate: 92,
  recentRate: 25,
  dropped: true,
  lastPresentLabel: '11/3',
  followUpLabel: null,
  followUpDate: null,
  ...partial,
});

describe('AbsenteeCard', () => {
  it('AC-01: 연속 결석과 평소 대비 급감을 보여주고, 상담록이 꺼져 있으면 상담 표시는 없다', () => {
    render(<AbsenteeCard students={[absentee({})]} counselingEnabled={false} />);
    const card = screen.getByRole('region', { name: '출석이 뜸해진 학생' });

    expect(within(card).getByText('3주 연속 결석 · 마지막 출석 11/3 주')).toBeInTheDocument();
    expect(within(card).getByText('평소 92% → 최근 25%')).toBeInTheDocument();
    expect(within(card).getByText('4주 중 3주 결석')).toBeInTheDocument();
    expect(within(card).queryByText(/상담/)).not.toBeInTheDocument();
  });

  it('AC-02: 상담록을 쓰면 상담 기록 여부를 보여준다', () => {
    render(
      <AbsenteeCard
        students={[
          absentee({ id: 1, name: '연락필요' }),
          absentee({ id: 2, name: '상담함', followUpLabel: '11/24', followUpDate: '2026-11-24', dropped: false }),
        ]}
        counselingEnabled
      />
    );

    expect(screen.getByText('상담 기록 없음')).toBeInTheDocument();
    expect(screen.getByText('상담 11/24')).toBeInTheDocument();
  });

  it('AC-03: 해당 학생이 없으면 안내 문구를 보여준다', () => {
    render(<AbsenteeCard students={[]} counselingEnabled={false} />);
    expect(screen.getByText('해당하는 학생이 없습니다.')).toBeInTheDocument();
  });
});
