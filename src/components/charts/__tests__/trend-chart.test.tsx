import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { TrendChart } from '../trend-chart';

describe('TrendChart 기록 없는 주', () => {
  it('TC-01: 값이 null인 주는 점을 찍지 않고 선을 끊으며, 최신 값 뱃지는 값이 있는 마지막 주에 붙는다', () => {
    const { container } = render(
      <TrendChart
        data={[
          { label: '11/3', value: 80 },
          { label: '11/10', value: null },
          { label: '11/17', value: 60 },
          { label: '11/24', value: 70 },
          { label: '12/1', value: null },
        ]}
        color="red"
        valueSuffix="%"
        compact
      />
    );

    // 점(rx가 있는 rect)은 값이 있는 3주만
    expect(container.querySelectorAll('rect[rx]')).toHaveLength(3);
    // 선은 두 구간으로 끊긴다 (M이 두 번)
    const line = container.querySelector('path[fill="none"]')!;
    expect(line.getAttribute('d')!.match(/M/g)).toHaveLength(2);
    expect(screen.getByText('70%')).toBeInTheDocument();
    expect(screen.queryByText('0%')).not.toBeInTheDocument();
  });

  it('TC-02: 모든 주가 기록 없음이면 "기록 없음"을 보여준다', () => {
    render(<TrendChart data={[{ label: '11/24', value: null }, { label: '12/1', value: null }]} color="red" valueSuffix="%" compact />);
    expect(screen.getByText('기록 없음')).toBeInTheDocument();
  });
});

describe('TrendChart 평소 범위와 행사', () => {
  it('TC-03: 평소 범위 띠를 그리고, 띠 아래로 벗어난 점을 표시하며, 행사가 있는 주에 ▲를 단다', () => {
    const { container } = render(
      <TrendChart
        data={[
          { label: '11/17', value: 80, band: { low: 60, high: 95 }, flag: null },
          { label: '11/24', value: 40, band: { low: 60, high: 95 }, flag: 'low', events: ['추수감사절'] },
        ]}
        color="red"
        valueSuffix="%"
        compact
      />
    );
    expect(screen.getByTestId('trend-band')).toBeInTheDocument();
    expect(container.querySelectorAll('rect[data-flag="low"]')).toHaveLength(1);
    expect(screen.getAllByTestId('trend-event')).toHaveLength(1);
  });
});
