import { LineChart } from 'lucide-react';
import { TrendChart } from '@/components/charts/trend-chart';
import type { DepartmentTrend } from '@/lib/actions/analytics';
import { DEPARTMENT_CHART_COLOR } from './department-colors';

/** 가장 최근에 기록이 있는 주가 평소 범위 안인지 한 줄로 설명합니다. */
function latestStatus(trend: DepartmentTrend): { text: string; tone: 'normal' | 'low' | 'high' | 'muted' } {
  const latest = [...trend.points].reverse().find((p) => p.value !== null);
  if (!latest) return { text: '최근 8주 출석 기록 없음', tone: 'muted' };
  const baseline = trend.baseline != null ? ` · 평소 ${trend.baseline}%` : '';
  if (latest.flag === 'low') return { text: `${latest.label} 주 평소보다 낮음${baseline}`, tone: 'low' };
  if (latest.flag === 'high') return { text: `${latest.label} 주 평소보다 높음${baseline}`, tone: 'high' };
  if (latest.band) return { text: `${latest.label} 주 평소 범위 안${baseline}`, tone: 'normal' };
  return { text: '평소 범위를 계산하기엔 기록이 부족합니다', tone: 'muted' };
}

const TONE_CLASS = {
  normal: 'text-muted-foreground',
  low: 'font-semibold text-destructive',
  high: 'font-semibold text-emerald-600 dark:text-emerald-400',
  muted: 'text-muted-foreground',
} as const;

/**
 * 부서별 출석률 추이 카드.
 * 부서 인원이 적으면 한두 명 차이로도 출석률이 크게 흔들리므로, 평소 범위를 띠로 보여주고
 * 띠 아래로 벗어난 주만 빨간 점으로 강조합니다. 행사가 있던 주는 ▲로 표시합니다.
 */
export function AttendanceTrendCard({ trends }: { trends: DepartmentTrend[] }) {
  return (
    <section aria-label="부서별 출석률 추이" className="rounded-2xl border bg-card shadow-sm">
      <div className="p-5 pb-2">
        <h3 className="text-sm font-semibold flex items-center gap-2">
          <LineChart className="h-4 w-4 text-primary" />
          부서별 출석률 추이 (최근 8주)
        </h3>
        <p className="text-xs text-muted-foreground mt-0.5">
          옅은 띠는 그 주 인원으로 볼 때 우연히 오르내릴 수 있는 평소 범위입니다. 띠 아래로 벗어난 주만 빨간 점으로 표시합니다.
          출석 체크를 하지 않은 주는 선이 끊겨 보입니다.
        </p>
        <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
          <span className="flex items-center gap-1">
            <span className="inline-block h-2.5 w-4 rounded-sm bg-primary/15" aria-hidden /> 평소 범위
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-block h-2 w-2 rounded-full bg-destructive" aria-hidden /> 평소보다 낮은 주
          </span>
          <span className="flex items-center gap-1">
            <span className="text-amber-600 dark:text-amber-400" aria-hidden>▲</span> 행사 (그래프를 누르고 있으면 이름 표시)
          </span>
        </p>
      </div>
      <div className="px-5 pb-5 grid grid-cols-1 sm:grid-cols-3 gap-4">
        {trends.map((dept) => {
          const status = latestStatus(dept);
          return (
            <div key={dept.department} className="min-w-0">
              <p className="text-xs font-medium mb-1 flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: DEPARTMENT_CHART_COLOR[dept.department] }} />
                {dept.department}
              </p>
              <TrendChart
                data={dept.points}
                color={DEPARTMENT_CHART_COLOR[dept.department]}
                height={90}
                valueSuffix="%"
                compact
              />
              <p className={`mt-1.5 text-[11px] ${TONE_CLASS[status.tone]}`}>{status.text}</p>
            </div>
          );
        })}
      </div>
    </section>
  );
}
