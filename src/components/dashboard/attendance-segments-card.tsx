import { Users } from 'lucide-react';
import { SEGMENTS, type DepartmentSegments, type SegmentKey } from '@/lib/attendance-insights';

const SEGMENT_CLASS: Record<SegmentKey, string> = {
  steady: 'bg-emerald-500',
  irregular: 'bg-sky-500',
  fading: 'bg-amber-500',
  lost: 'bg-rose-500',
};

const total = (counts: Record<SegmentKey, number>) => SEGMENTS.reduce((sum, s) => sum + counts[s.key], 0);
const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

/** 8주 전과 비교한 변화 한 줄: 꾸준 인원과 (뜸해짐+장기결석) 인원 */
function changeText(d: DepartmentSegments): string {
  if (total(d.previous) === 0) return '8주 전 기록이 없어 비교하지 않습니다';
  const steady = d.current.steady - d.previous.steady;
  const atRisk = d.current.fading + d.current.lost - (d.previous.fading + d.previous.lost);
  return `8주 전보다 꾸준 ${signed(steady)}명 · 뜸해짐·장기결석 ${signed(atRisk)}명`;
}

/**
 * 부서별 출석 유형 카드: 최근 8주 출석률로 학생을 꾸준 / 간헐 / 뜸해짐 / 장기결석으로 나눠
 * 부서별 비율과 8주 전 대비 변화를 보여줍니다.
 */
export function AttendanceSegmentsCard({ segments }: { segments: DepartmentSegments[] }) {
  return (
    <section aria-label="부서별 출석 유형" className="rounded-2xl border bg-card shadow-sm">
      <div className="p-5 pb-2">
        <h3 className="text-sm font-semibold flex items-center gap-2">
          <Users className="h-4 w-4 text-sky-600 dark:text-sky-400" />
          부서별 출석 유형 (최근 8주)
        </h3>
        <p className="text-xs text-muted-foreground mt-0.5">
          최근 8주 출석률로 학생을 나눴습니다. 출석 체크 기록이 2주 미만인 학생은 빼고 셉니다.
        </p>
        <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
          {SEGMENTS.map((s) => (
            <li key={s.key} className="flex items-center gap-1">
              <span className={`inline-block h-2 w-2 rounded-full ${SEGMENT_CLASS[s.key]}`} aria-hidden />
              {s.label} <span className="text-muted-foreground/80">({s.rule})</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="px-5 pb-5 space-y-4">
        {segments.map((d) => {
          const sum = total(d.current);
          return (
            <div key={d.department} className="space-y-1.5">
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="font-medium">{d.department}</span>
                <span className="text-muted-foreground tabular-nums">
                  {sum}명{d.unclassified > 0 ? ` (기록 부족 ${d.unclassified}명 제외)` : ''}
                </span>
              </div>
              {sum > 0 ? (
                <>
                  <div className="flex h-3 w-full overflow-hidden rounded-full bg-muted" role="img" aria-label={`${d.department} 출석 유형: ${SEGMENTS.map((s) => `${s.label} ${d.current[s.key]}명`).join(', ')}`}>
                    {SEGMENTS.map((s) =>
                      d.current[s.key] > 0 ? (
                        <span
                          key={s.key}
                          className={`h-full ${SEGMENT_CLASS[s.key]}`}
                          style={{ width: `${(d.current[s.key] / sum) * 100}%` }}
                        />
                      ) : null
                    )}
                  </div>
                  <p className="text-[11px] text-muted-foreground tabular-nums">
                    {SEGMENTS.map((s) => `${s.label} ${d.current[s.key]}`).join(' · ')}
                  </p>
                  <p className="text-[11px] text-muted-foreground">{changeText(d)}</p>
                </>
              ) : (
                <p className="text-[11px] text-muted-foreground">최근 8주 출석 기록이 부족합니다.</p>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
