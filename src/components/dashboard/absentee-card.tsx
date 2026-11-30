import { UserX } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { STREAK_ALERT } from '@/lib/absentee-rules';
import type { FrequentAbsentee } from '@/lib/actions/analytics';

interface AbsenteeCardProps {
  students: FrequentAbsentee[];
  /** 상담록 기능을 쓰는 경우에만 상담 기록 여부를 보여줍니다 */
  counselingEnabled: boolean;
}

/**
 * 대시보드 '출석이 뜸해진 학생' 카드.
 * 연속 결석, 평소 대비 급감, (상담록을 쓰면) 최근 상담 여부를 한 줄에 보여줘 먼저 연락할 학생을 고르게 합니다.
 */
export function AbsenteeCard({ students, counselingEnabled }: AbsenteeCardProps) {
  return (
    <section aria-label="출석이 뜸해진 학생" className="rounded-2xl border bg-card shadow-sm">
      <div className="p-5 pb-2">
        <h3 className="text-sm font-semibold flex items-center gap-2">
          <UserX className="h-4 w-4 text-destructive" />
          출석이 뜸해진 학생
        </h3>
        <p className="text-xs text-muted-foreground mt-0.5">
          최근 4주 중 2주 이상 결석했거나 {STREAK_ALERT}주 이상 연속 결석한 학생입니다. 출석 체크를 하지 않은 주는 결석으로 세지 않습니다.
          {counselingEnabled
            ? ' 최근 4주 안에 상담 기록이 없는 학생이 위에 옵니다.'
            : ' 연속 결석이 긴 학생이 위에 옵니다.'}
        </p>
      </div>
      <div className="px-5 pb-5">
        {students.length > 0 ? (
          <ul className="divide-y">
            {students.map((s) => {
              const longStreak = s.streak >= STREAK_ALERT;
              const details: string[] = [];
              if (s.streak >= 2) details.push(`${s.streak}주 연속 결석`);
              details.push(s.lastPresentLabel ? `마지막 출석 ${s.lastPresentLabel} 주` : '최근 16주간 출석 없음');

              return (
                <li key={s.id} className="py-3 flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-medium truncate">{s.name}</span>
                      <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4 bg-primary/10 text-primary border-0 shrink-0">
                        {s.department}
                      </Badge>
                    </div>
                    <p className={`text-xs ${longStreak ? 'font-semibold text-destructive' : 'text-muted-foreground'}`}>
                      {details.join(' · ')}
                    </p>
                    {(s.dropped || counselingEnabled) && (
                      <div className="flex flex-wrap gap-1.5">
                        {s.dropped && s.baselineRate !== null && s.recentRate !== null && (
                          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                            평소 {s.baselineRate}% → 최근 {s.recentRate}%
                          </span>
                        )}
                        {counselingEnabled &&
                          (s.followUpLabel ? (
                            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                              상담 {s.followUpLabel}
                            </span>
                          ) : (
                            <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
                              상담 기록 없음
                            </span>
                          ))}
                      </div>
                    )}
                  </div>
                  <Badge variant="outline" className="shrink-0 text-destructive border-destructive/30 bg-destructive/5">
                    {s.recordedWeeks}주 중 {s.absentWeeks}주 결석
                  </Badge>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground py-6 text-center">해당하는 학생이 없습니다.</p>
        )}
      </div>
    </section>
  );
}
