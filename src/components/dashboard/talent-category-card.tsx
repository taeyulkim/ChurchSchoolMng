import { Coins } from 'lucide-react';
import type { DepartmentTalentCategories } from '@/lib/actions/analytics';
import { PASSBOOK_COLUMNS } from '@/lib/talent-categories';
import { DEPARTMENT_CHART_COLOR } from './department-colors';

const CATEGORY_CLASS: Record<string, string> = {
  attendance: 'bg-indigo-400',
  verse: 'bg-violet-500',
  evangelism: 'bg-emerald-500',
  bible: 'bg-amber-500',
  birthday: 'bg-pink-400',
  other: 'bg-slate-400',
};

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/**
 * 부서별 달란트 항목 구성 카드: 출석한 학생 1명당 받은 달란트를 주별·항목별 누적 막대로 보여줍니다.
 * 출석 달란트는 거의 모든 학생에게 같이 붙으므로, 항목별로 나눠야 암송·전도 등 운영 차이가 보입니다.
 */
export function TalentCategoryCard({ departments }: { departments: DepartmentTalentCategories[] }) {
  const yMax = Math.max(1, ...departments.flatMap((d) => d.weeks.map((w) => w.total ?? 0)));

  return (
    <section aria-label="부서별 달란트 항목 구성" className="rounded-2xl border bg-card shadow-sm">
      <div className="p-5 pb-2">
        <h3 className="text-sm font-semibold flex items-center gap-2">
          <Coins className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          부서별 달란트 항목 구성
        </h3>
        <p className="text-xs text-muted-foreground mt-0.5">
          출석한 학생 1명당 받은 달란트를 항목별로 쌓았습니다 (최근 8주, 정정한 달란트는 뺍니다).
        </p>
        <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
          {PASSBOOK_COLUMNS.map((c) => (
            <li key={c.key} className="flex items-center gap-1">
              <span className={`inline-block h-2 w-2 rounded-sm ${CATEGORY_CLASS[c.key]}`} aria-hidden />
              {c.label}
            </li>
          ))}
        </ul>
      </div>
      <div className="p-5 pt-3 grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3 gap-5">
        {departments.map((dept) => {
          const nonZero = dept.average.filter((a) => a.value > 0);
          return (
            <div key={dept.department} className="min-w-0">
              <div className="mb-1.5 flex items-baseline justify-between gap-2 text-xs">
                <span className="flex items-center gap-1.5 font-medium">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: DEPARTMENT_CHART_COLOR[dept.department] }} />
                  {dept.department}
                </span>
                <span className="text-muted-foreground tabular-nums">
                  {dept.averageTotal !== null ? `평균 ${fmt(dept.averageTotal)}개` : '기록 없음'}
                </span>
              </div>

              <div className="flex h-16 items-end gap-1">
                {dept.weeks.map((w) => (
                  <div
                    key={w.label}
                    role="img"
                    aria-label={
                      w.total === null
                        ? `${w.label} 주: 출석 기록 없음`
                        : `${w.label} 주: ${w.parts.filter((p) => p.value > 0).map((p) => `${p.label} ${fmt(p.value)}`).join(', ') || '0'}`
                    }
                    className="flex h-full flex-1 flex-col-reverse"
                  >
                    {w.total === null ? (
                      <span className="h-px w-full border-t border-dashed border-muted-foreground/40" />
                    ) : (
                      w.parts.map((p) =>
                        p.value > 0 ? (
                          <span
                            key={p.category}
                            className={`w-full first:rounded-b-sm last:rounded-t-sm ${CATEGORY_CLASS[p.category] ?? CATEGORY_CLASS.other}`}
                            style={{ height: `${(p.value / yMax) * 100}%` }}
                          />
                        ) : null
                      )
                    )}
                  </div>
                ))}
              </div>
              <div className="mt-1 flex justify-between text-[10px] text-muted-foreground">
                <span>{dept.weeks[0]?.label}</span>
                <span>{dept.weeks[dept.weeks.length - 1]?.label}</span>
              </div>

              <p className="mt-1.5 text-[11px] text-muted-foreground tabular-nums">
                {nonZero.length > 0 ? nonZero.map((a) => `${a.label} ${fmt(a.value)}`).join(' · ') : '최근 8주 기록이 없습니다'}
              </p>
            </div>
          );
        })}
      </div>
    </section>
  );
}
