import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TalentRankingCard, type TalentRankingEntry } from '../talent-ranking-card';

const students: TalentRankingEntry[] = [
  { name: '오래다닌', department: '청소년부', balance: 300, earnedRecent: 2, earnedYear: 40 },
  { name: '요즘열심', department: '어린이부', balance: 5, earnedRecent: 15, earnedYear: 60 },
  { name: '이번엔없음', department: '유치부', balance: 20, earnedRecent: 0, earnedYear: 10 },
];

const namesInOrder = () =>
  screen.getAllByText(/^(오래다닌|요즘열심|이번엔없음)$/).map((el) => el.textContent);

describe('TalentRankingCard', () => {
  it('RC-01: 기본은 최근 4주 동안 받은 달란트 순위이고, 받은 달란트가 없는 학생은 상위 목록에서 뺀다', () => {
    render(<TalentRankingCard students={students} />);

    expect(screen.getByRole('button', { name: '최근 4주' })).toHaveAttribute('aria-pressed', 'true');
    expect(namesInOrder()).toEqual(['요즘열심', '오래다닌']);
    // 잔액 300인 학생이 1등이 아니다
    expect(screen.getByRole('button', { name: /전체보기/ })).toBeInTheDocument();
  });

  it('RC-02: 기준을 바꾸면 순위가 바뀐다 (올해 / 현재 잔액)', async () => {
    const user = userEvent.setup();
    render(<TalentRankingCard students={students} />);

    await user.click(screen.getByRole('button', { name: '현재 잔액' }));
    expect(screen.getByRole('button', { name: '현재 잔액' })).toHaveAttribute('aria-pressed', 'true');
    expect(namesInOrder()).toEqual(['오래다닌', '이번엔없음', '요즘열심']);

    await user.click(screen.getByRole('button', { name: '올해' }));
    expect(namesInOrder()).toEqual(['요즘열심', '오래다닌', '이번엔없음']);
  });

  it('RC-03: 기간 안에 받은 달란트가 아무도 없으면 안내 문구를 보여준다', () => {
    render(<TalentRankingCard students={[{ ...students[2] }]} />);
    expect(screen.getByText('최근 4주 동안 받은 달란트가 없습니다.')).toBeInTheDocument();
  });
});
