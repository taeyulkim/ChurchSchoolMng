import { Sprout } from 'lucide-react';
import { RETENTION_MILESTONES, type CohortRow, type MilestoneResult } from '@/lib/attendance-insights';

function Cell({ m }: { m: MilestoneResult }) {
  if (m.measured === 0) {
    return (
      <td className="px-2 py-2 text-center text-muted-foreground" title="아직 그만큼 시간이 지나지 않았습니다">
        —
      </td>
    );
  }
  const rate = Math.round((m.retained / m.measured) * 100);
  const tone = rate >= 70 ? 'text-emerald-700 dark:text-emerald-400' : rate < 40 ? 'text-destructive' : '';
  return (
    <td className="px-2 py-2 text-center tabular-nums">
      <span className={`block text-sm font-semibold ${tone}`}>{rate}%</span>
      <span className="block text-[10px] text-muted-foreground">
        {m.retained}/{m.measured}명
      </span>
    </td>
  );
}

/**
 * 새 친구 정착률 카드: 등록 월별로 새 친구가 등록 후 4·8·12주째에도 나오는 비율.
 */
export function RetentionCard({ cohorts }: { cohorts: CohortRow[] }) {
  return (
    <section aria-label="새 친구 정착률" className="rounded-2xl border bg-card shadow-sm">
      <div className="p-5 pb-2">
        <h3 className="text-sm font-semibold flex items-center gap-2">
          <Sprout className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          새 친구 정착률 (최근 6개월 등록)
        </h3>
        <p className="text-xs text-muted-foreground mt-0.5">
          등록 후 4·8·12주째(그 전 4주 안에 한 번 이상 출석)에도 나오는 새 친구 비율입니다.
          처음 시스템에 한꺼번에 넣은 학생은 빼고, 첫 출석 체크 뒤에 등록한 학생만 셉니다.
        </p>
      </div>
      <div className="px-5 pb-5">
        {cohorts.length > 0 ? (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[300px] text-xs">
                <thead>
                  <tr className="border-b text-muted-foreground">
                    <th scope="col" className="px-2 py-2 text-left font-medium">등록 월</th>
                    <th scope="col" className="px-2 py-2 text-center font-medium">새 친구</th>
                    {RETENTION_MILESTONES.map((w) => (
                      <th key={w} scope="col" className="px-2 py-2 text-center font-medium">
                        {w}주 후
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {cohorts.map((row) => (
                    <tr key={row.month} className={row.month === 'all' ? 'bg-muted/40 font-semibold' : ''}>
                      <th scope="row" className="px-2 py-2 text-left font-medium">{row.label}</th>
                      <td className="px-2 py-2 text-center tabular-nums">{row.total}명</td>
                      {row.milestones.map((m) => (
                        <Cell key={m.weeks} m={m} />
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-[11px] text-muted-foreground">— 는 아직 그만큼 시간이 지나지 않았다는 뜻입니다.</p>
          </>
        ) : (
          <p className="py-6 text-center text-sm text-muted-foreground">최근 6개월 동안 등록한 새 친구가 없습니다.</p>
        )}
      </div>
    </section>
  );
}
