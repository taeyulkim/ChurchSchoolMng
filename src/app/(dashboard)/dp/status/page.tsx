'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Loader2, Printer } from 'lucide-react';
import { DpHeader } from '@/components/dp/dp-tabs';
import { HistoryDialog } from '@/components/dp/history-dialog';
import { LoadFailed } from '@/components/roster/shared';
import { Button } from '@/components/ui/button';
import { getDpStatus, type DpStatusData } from '@/lib/actions/dp';
import { getKstDateString } from '@/lib/date-kst';
import { teamTotals, type DpSummary, type WeekStudent } from '@/lib/dp';
import { cn } from '@/lib/utils';

export default function DpStatusPage() {
  const [today] = useState(() => getKstDateString());
  const [year, setYear] = useState(() => Number(today.slice(0, 4)));
  const [data, setData] = useState<DpStatusData | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<WeekStudent | null>(null);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current;
    const res = await getDpStatus(year).catch(() => null);
    if (request !== latest.current) return;
    setFailed(!res?.success);
    setData(res?.data ?? null);
  }, [year]);

  useEffect(() => {
    void load();
  }, [load]);

  const summary = new Map<number, DpSummary>((data?.summary ?? []).map((s) => [s.student_id, { accumulated: s.accumulated, balance: s.balance }]));
  const teams = data ? teamTotals(data.teams, data.teamMembers, summary) : [];

  return (
    <div className="space-y-5">
      <DpHeader description="누적은 모은 점수(시장에서 써도 줄지 않음), 잔액은 DP 시장에서 쓸 수 있는 점수입니다." />
      <h1 className="hidden text-xl font-bold print:block">{year}년 어린이부 디사이플 포인트</h1>

      <div className="flex items-center gap-2 print:hidden">
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon-lg" aria-label="이전 해" onClick={() => setYear(year - 1)}><ChevronLeft /></Button>
          <span className="w-16 text-center font-semibold">{year}년</span>
          <Button variant="outline" size="icon-lg" aria-label="다음 해" onClick={() => setYear(year + 1)}><ChevronRight /></Button>
        </div>
        <Button variant="outline" size="lg" className="ml-auto" onClick={() => window.print()}><Printer />인쇄</Button>
      </div>

      {failed ? (
        <LoadFailed onRetry={load} />
      ) : !data ? (
        <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
      ) : (
        <>
          {teams.length > 0 && (
            <section aria-label="모둠 대항전" className="space-y-2">
              <h2 className="font-semibold">모둠 대항전 (누적 DP)</h2>
              <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {teams.map((team, i) => (
                  <li key={team.id} className="flex items-center gap-3 rounded-xl border bg-card p-3 shadow-sm">
                    <span className={cn('flex size-8 items-center justify-center rounded-full text-sm font-bold', i === 0 ? 'bg-amber-400 text-amber-950' : 'bg-muted')}>{i + 1}</span>
                    <span className="font-medium">{team.name}</span>
                    <span className="text-xs text-muted-foreground">{team.members}명</span>
                    <span className="ml-auto text-lg font-bold tabular-nums">{team.total}</span>
                  </li>
                ))}
              </ol>
            </section>
          )}

          <section className="overflow-hidden rounded-xl border bg-card shadow-sm">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">이름</th>
                  <th className="px-3 py-2 text-right font-medium">누적</th>
                  <th className="px-3 py-2 text-right font-medium">잔액</th>
                  <th className="px-3 py-2 text-left font-medium">배지</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data.students.map((student) => {
                  const s = summary.get(student.id) ?? { accumulated: 0, balance: 0 };
                  const badges = data.promotions.filter((p) => p.student_id === student.id).map((p) => p.level).sort();
                  return (
                    <tr key={student.id}>
                      <td className="px-3 py-1.5">
                        <button
                          type="button"
                          aria-label={`${student.name} 기록`}
                          className="min-h-9 text-left font-medium hover:text-primary hover:underline"
                          onClick={() => setOpen(student)}
                        >
                          {student.name}
                        </button>
                      </td>
                      <td className="px-3 py-1.5 text-right font-semibold tabular-nums">{s.accumulated}</td>
                      <td className={cn('px-3 py-1.5 text-right tabular-nums', s.balance < 0 && 'font-semibold text-destructive')}>{s.balance}</td>
                      <td className="px-3 py-1.5">
                        <div className="flex flex-wrap gap-1">
                          {badges.map((level) => (
                            <span key={level} className="rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">Lv.{level}</span>
                          ))}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        </>
      )}

      {open && data && (
        <HistoryDialog
          student={open}
          year={year}
          balance={summary.get(open.id)?.balance ?? 0}
          today={today}
          canWrite={data.canWrite}
          onClose={() => setOpen(null)}
          onChanged={load}
        />
      )}
    </div>
  );
}
