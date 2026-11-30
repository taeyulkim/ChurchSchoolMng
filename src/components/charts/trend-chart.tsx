'use client';

import { useId, useState, type MouseEvent, type TouchEvent } from 'react';

export interface TrendPoint {
  label: string;
  /** 기록이 없는 구간은 null - 0으로 그리지 않고 선을 끊습니다 */
  value: number | null;
  /** 툴팁에 함께 보여줄 설명 (예: '12/24명') */
  detail?: string | null;
  /** 평소 범위 띠 */
  band?: { low: number; high: number } | null;
  /** 평소 범위를 벗어난 점: low면 빨간 점으로 강조 */
  flag?: 'low' | 'high' | null;
  /** 그 구간의 행사 (아래쪽에 ▲ 표시, 툴팁에 이름) */
  events?: string[];
}

interface TrendChartProps {
  data: TrendPoint[];
  color: string;
  height?: number;
  yMax?: number;
  valueSuffix?: string;
  area?: boolean;
  compact?: boolean;
}

const VB_W = 400;

/** 축 눈금이 깔끔한 숫자가 되도록 위쪽으로 반올림합니다 (예: 17 -> 20, 3 -> 5). */
function niceMax(raw: number): number {
  if (raw <= 0) return 1;
  const exponent = Math.floor(Math.log10(raw));
  const magnitude = Math.pow(10, exponent);
  const residual = raw / magnitude;
  let niceResidual: number;
  if (residual <= 1) niceResidual = 1;
  else if (residual <= 2) niceResidual = 2;
  else if (residual <= 5) niceResidual = 5;
  else niceResidual = 10;
  return niceResidual * magnitude;
}

function formatValue(v: number): string {
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
}

/** 값이 있는 점끼리 이어진 구간(인덱스 목록)으로 나눕니다. */
function splitSegments(data: TrendPoint[]): number[][] {
  const segments: number[][] = [];
  let current: number[] = [];
  data.forEach((d, i) => {
    if (d.value === null) {
      if (current.length) segments.push(current);
      current = [];
    } else {
      current.push(i);
    }
  });
  if (current.length) segments.push(current);
  return segments;
}

/**
 * 가벼운 SVG 라인/영역 차트.
 * - Y축 눈금(0/중간/최고)을 왼쪽에, 마지막 값 뱃지를 그래프 위에 항상 표시해
 *   상호작용 없이도 값을 알 수 있습니다.
 * - Y축 라벨은 플렉스 박스로 배치해 SVG를 반응형으로 비균등 스케일해도 글자가
 *   눌리거나 늘어나지 않습니다.
 * - 마우스 호버와 터치 모두 크로스헤어 + 툴팁을 지원합니다.
 * - compact=true면 미니 스파크라인으로 렌더링합니다 (부서별 소형 차트용).
 * - 값이 null인 주(기록 없음)는 0으로 그리지 않고 선을 끊습니다.
 * - band가 있으면 평소 범위를 옅은 띠로 그리고, 띠 아래로 벗어난 점(flag='low')은 빨간 점으로 강조합니다.
 * - events가 있는 주는 아래쪽에 ▲ 표시를 하고 툴팁에 행사 이름을 보여줍니다.
 */
export function TrendChart({ data, color, height = 160, yMax, valueSuffix = '', area = false, compact = false }: TrendChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const gradId = useId();

  const values = data.map((d) => d.value).filter((v): v is number => v !== null);
  const rawMax = yMax ?? Math.max(1, ...values);
  const axisMax = valueSuffix === '%' ? 100 : niceMax(rawMax);

  const padTop = compact ? 10 : 16;
  const padBottom = compact ? 2 : 18;
  const padX = compact ? 4 : 6;
  const plotW = VB_W - padX * 2;
  const plotH = height - padTop - padBottom;

  const xFor = (i: number) => padX + (data.length <= 1 ? plotW / 2 : (i / (data.length - 1)) * plotW);
  const yFor = (v: number) => padTop + plotH - (Math.min(v, axisMax) / axisMax) * plotH;
  const xPct = (i: number) => (xFor(i) / VB_W) * 100;

  const segments = splitSegments(data);
  const segmentPath = (seg: number[]) =>
    seg.map((i, j) => `${j === 0 ? 'M' : 'L'} ${xFor(i)} ${yFor(data[i].value as number)}`).join(' ');
  const pathD = segments.map(segmentPath).join(' ');
  const areaD = segments
    .map((seg) => `${segmentPath(seg)} L ${xFor(seg[seg.length - 1])} ${padTop + plotH} L ${xFor(seg[0])} ${padTop + plotH} Z`)
    .join(' ');

  // 평소 범위 띠: band가 있는 점끼리 이어진 구간마다 위 경계 → 아래 경계(역순)로 닫은 도형
  const bandSegments: number[][] = [];
  let bandCurrent: number[] = [];
  data.forEach((d, i) => {
    if (d.band) bandCurrent.push(i);
    else if (bandCurrent.length) {
      bandSegments.push(bandCurrent);
      bandCurrent = [];
    }
  });
  if (bandCurrent.length) bandSegments.push(bandCurrent);
  const bandD = bandSegments
    .map((seg) => {
      const edge = (seg.length === 1 ? [seg[0], seg[0]] : seg);
      const half = seg.length === 1 ? plotW / Math.max(1, data.length - 1) / 4 : 0;
      const xs = (i: number, j: number) => xFor(i) + (seg.length === 1 ? (j === 0 ? -half : half) : 0);
      const top = edge.map((i, j) => `${j === 0 ? 'M' : 'L'} ${xs(i, j)} ${yFor(data[i].band!.high)}`).join(' ');
      const bottom = [...edge].reverse().map((i, j) => `L ${xs(i, edge.length - 1 - j)} ${yFor(data[i].band!.low)}`).join(' ');
      return `${top} ${bottom} Z`;
    })
    .join(' ');

  const updateFromClientX = (clientX: number, rect: DOMRect) => {
    const frac = (clientX - rect.left) / rect.width;
    const idx = Math.round(frac * (data.length - 1));
    setHoverIdx(Math.max(0, Math.min(data.length - 1, idx)));
  };

  const handleMouseMove = (e: MouseEvent<SVGRectElement>) => {
    updateFromClientX(e.clientX, e.currentTarget.getBoundingClientRect());
  };

  const handleTouch = (e: TouchEvent<SVGRectElement>) => {
    const touch = e.touches[0];
    if (!touch) return;
    updateFromClientX(touch.clientX, e.currentTarget.getBoundingClientRect());
  };

  const hovered = hoverIdx !== null ? data[hoverIdx] : null;
  const dotSize = compact ? 3 : 4.4;

  // 최신 값 뱃지는 값이 있는 마지막 점에 붙입니다.
  let lastIdx = data.length - 1;
  while (lastIdx >= 0 && data[lastIdx].value === null) lastIdx -= 1;
  const lastValue = lastIdx >= 0 ? data[lastIdx].value : null;
  const showLatestBadge = lastValue !== null && hoverIdx === null;
  const badgeText = lastValue !== null ? `${formatValue(lastValue)}${valueSuffix}` : '';
  const badgeTopPct = lastValue !== null ? (yFor(lastValue) / height) * 100 : 0;

  // 표시 순서: 위쪽(최고값)부터 아래쪽(0)까지 - flex column과 순서를 맞춥니다.
  const gridValuesTopDown = compact ? [axisMax] : [axisMax, axisMax / 2, 0];
  const leftGutter = compact ? 22 : 30;

  return (
    <div className="flex w-full" style={{ height }}>
      {/* Y축 눈금 라벨: 플렉스 배치라 SVG 스케일과 무관하게 항상 또렷합니다 */}
      <div
        className="flex shrink-0 flex-col items-end text-muted-foreground"
        style={{ width: leftGutter, paddingTop: padTop, paddingBottom: padBottom, justifyContent: compact ? 'flex-start' : 'space-between' }}
      >
        {gridValuesTopDown.map((v) => (
          <span key={v} className="whitespace-nowrap leading-none" style={{ fontSize: compact ? 8 : 10 }}>
            {formatValue(v)}
            {valueSuffix}
          </span>
        ))}
      </div>

      <div className="relative min-w-0 flex-1 select-none">
        <svg viewBox={`0 0 ${VB_W} ${height}`} width="100%" height={height} preserveAspectRatio="none" className="absolute inset-0 overflow-visible">
          {bandD && <path d={bandD} fill={color} fillOpacity={0.12} stroke="none" data-testid="trend-band" />}

          {area && segments.length > 0 && (
            <>
              <defs>
                <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={color} stopOpacity="0.28" />
                  <stop offset="100%" stopColor={color} stopOpacity="0" />
                </linearGradient>
              </defs>
              <path d={areaD} fill={`url(#${gradId})`} stroke="none" />
            </>
          )}

          {gridValuesTopDown.map((v) => (
            <line
              key={v}
              x1={0}
              y1={yFor(v)}
              x2={VB_W}
              y2={yFor(v)}
              stroke="var(--border)"
              strokeOpacity={v === 0 ? 1 : 0.5}
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
            />
          ))}

          <path
            d={pathD}
            fill="none"
            stroke={color}
            strokeWidth={compact ? 2 : 2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />

          {data.map((d, i) => {
            if (d.value === null) return null;
            const low = d.flag === 'low';
            const size = low ? dotSize * 1.6 : dotSize;
            const dotColor = low ? 'var(--destructive)' : color;
            return (
              <rect
                key={i}
                x={xFor(i) - size / 2}
                y={yFor(d.value) - size / 2}
                width={size}
                height={size}
                rx={size / 2}
                fill={low || i === hoverIdx ? dotColor : 'var(--card)'}
                stroke={dotColor}
                strokeWidth={1.4}
                vectorEffect="non-scaling-stroke"
                data-flag={d.flag ?? undefined}
              />
            );
          })}

          {hoverIdx !== null && (
            <line
              x1={xFor(hoverIdx)}
              y1={padTop}
              x2={xFor(hoverIdx)}
              y2={padTop + plotH}
              stroke={color}
              strokeWidth={1}
              strokeDasharray="3 3"
              opacity={0.5}
              vectorEffect="non-scaling-stroke"
            />
          )}

          <rect
            x={0}
            y={0}
            width={VB_W}
            height={height}
            fill="transparent"
            onMouseMove={handleMouseMove}
            onMouseLeave={() => setHoverIdx(null)}
            onTouchStart={handleTouch}
            onTouchMove={handleTouch}
            onTouchEnd={() => setHoverIdx(null)}
          />
        </svg>

        {/* 마지막(최신) 값 뱃지 - 상호작용 없이도 현재 값을 보여줍니다 */}
        {showLatestBadge && (
          <span
            className="pointer-events-none absolute -translate-x-full -translate-y-full whitespace-nowrap rounded-full px-1.5 py-0.5 font-bold text-white"
            style={{
              left: `${xPct(lastIdx)}%`,
              top: `${badgeTopPct}%`,
              marginTop: -6,
              marginLeft: 4,
              fontSize: compact ? 8 : 10,
              backgroundColor: color,
            }}
          >
            {badgeText}
          </span>
        )}

        {/* 행사가 있던 주 표시 */}
        {data.map((d, i) =>
          d.events && d.events.length > 0 ? (
            <span
              key={`event-${i}`}
              aria-hidden
              data-testid="trend-event"
              className="pointer-events-none absolute -translate-x-1/2 leading-none text-amber-600 dark:text-amber-400"
              style={{ left: `${xPct(i)}%`, top: `${((padTop + plotH) / height) * 100}%`, marginTop: -8, fontSize: compact ? 8 : 10 }}
            >
              ▲
            </span>
          ) : null
        )}

        {values.length === 0 && (
          <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-muted-foreground">
            기록 없음
          </span>
        )}

        {/* X축 라벨 (양 끝 + 호버 시 해당 라벨) */}
        {!compact &&
          data.map((d, i) => {
            if (i !== 0 && i !== data.length - 1 && i !== hoverIdx) return null;
            return (
              <span
                key={i}
                className="pointer-events-none absolute bottom-0 whitespace-nowrap text-[10px] text-muted-foreground"
                style={{
                  left: `${xPct(i)}%`,
                  transform: i === 0 ? 'translateX(0)' : i === data.length - 1 ? 'translateX(-100%)' : 'translateX(-50%)',
                }}
              >
                {d.label}
              </span>
            );
          })}

        {hovered && hoverIdx !== null && (
          <div
            className="pointer-events-none absolute top-0 z-10 whitespace-nowrap rounded-md border bg-popover px-2 py-1 text-xs text-popover-foreground shadow-sm"
            style={{
              left: `${xPct(hoverIdx)}%`,
              // 양 끝에서는 카드 밖으로 넘치지 않게 한쪽으로 붙입니다
              transform: hoverIdx < data.length / 3 ? 'translateX(0)' : hoverIdx > (data.length * 2) / 3 ? 'translateX(-100%)' : 'translateX(-50%)',
            }}
          >
            <span className="font-medium">{hovered.label}</span>
            <span className="ml-1 text-muted-foreground">
              {hovered.value === null ? '기록 없음' : `${formatValue(hovered.value)}${valueSuffix}`}
              {hovered.detail ? ` (${hovered.detail})` : ''}
            </span>
            {hovered.flag === 'low' && <span className="block font-medium text-destructive">평소보다 낮음</span>}
            {hovered.flag === 'high' && <span className="block font-medium text-emerald-600 dark:text-emerald-400">평소보다 높음</span>}
            {hovered.band && (
              <span className="block text-muted-foreground">
                평소 범위 {hovered.band.low}~{hovered.band.high}{valueSuffix}
              </span>
            )}
            {hovered.events?.map((e) => (
              <span key={e} className="block text-amber-700 dark:text-amber-300">▲ {e}</span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
