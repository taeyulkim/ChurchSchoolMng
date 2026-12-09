'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Gift, Loader2, Save } from 'lucide-react';
import { toast } from 'sonner';
import { DpHeader } from '@/components/dp/dp-tabs';
import { GrantDialog } from '@/components/dp/grant-dialog';
import { FloatingBar, LoadFailed, selectClass } from '@/components/roster/shared';
import { Button } from '@/components/ui/button';
import { getDpWeek, saveDpWeek, type DpGroupFilter, type DpWeekData } from '@/lib/actions/dp';
import { getKstDateString } from '@/lib/date-kst';
import {
  buildWeekGrid, ruleFor, shiftDays, sundayOnOrBefore, weekEntries, weekTotal,
  type DpWeeklyCode, type WeekRow,
} from '@/lib/dp';
import { cn } from '@/lib/utils';

const CHECK_CODES: DpWeeklyCode[] = ['attendance', 'early', 'bible', 'note'];

function formatSunday(date: string) {
  const [, m, d] = date.split('-').map(Number);
  return `${m}/${d}(주일)`;
}

export default function DpWeekPage() {
  const [today] = useState(() => getKstDateString());
  const [date, setDate] = useState(() => sundayOnOrBefore(today));
  const [group, setGroup] = useState<DpGroupFilter | 'auto'>('auto');
  const [data, setData] = useState<DpWeekData | null>(null);
  const [rows, setRows] = useState<WeekRow[]>([]);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [granting, setGranting] = useState(false);
  /** 교사가 직접 누른 칸이 있는지 (출석부에서 미리 채운 것은 빼고) */
  const [touched, setTouched] = useState(false);
  const latest = useRef(0);
  /** 'auto'로 연 분반을 표시만 바꿀 때 다시 불러오지 않도록 */
  const skipLoad = useRef<string | null>(null);

  const load = useCallback(async () => {
    const request = ++latest.current;
    const res = await getDpWeek(date, group).catch(() => null);
    if (request !== latest.current) return;
    if (!res?.success || !res.data) {
      setFailed(true);
      return;
    }
    const d = res.data;
    setFailed(false);
    setData(d);
    setRows(buildWeekGrid({ students: d.students, saved: d.saved, presentIds: new Set(d.presentIds), rules: d.rules }));
    setTouched(false);
    if (group === 'auto') {
      skipLoad.current = `${date}|${d.group}`;
      setGroup(d.group);
    }
  }, [date, group]);

  useEffect(() => {
    if (skipLoad.current === `${date}|${group}`) {
      skipLoad.current = null;
      return;
    }
    void load();
  }, [load, date, group]);

  const entries = data ? weekEntries(rows, data.saved) : [];

  function move(change: () => void) {
    if (touched && entries.length > 0 && !confirm('저장하지 않은 체크가 있습니다. 저장하지 않고 넘어갈까요?')) return;
    change();
  }

  function setValue(studentId: number, code: DpWeeklyCode, points: number) {
    setTouched(true);
    setRows((prev) => prev.map((r) => (r.student.id === studentId ? { ...r, prefilled: false, values: { ...r.values, [code]: points } } : r)));
  }

  async function handleSave() {
    setBusy(true);
    const res = await saveDpWeek(date, entries).catch(() => null);
    setBusy(false);
    if (!res?.success) {
      toast.error(res?.error ?? '저장하지 못했습니다. 체크한 내용은 그대로 있습니다.');
      return;
    }
    toast.success(`${formatSunday(date)} DP를 저장했습니다.`);
    await load();
  }

  const verse = data ? ruleFor(data.rules, 'verse') : undefined;
  const verseOptions = verse ? Array.from({ length: verse.max_points - verse.min_points + 1 }, (_, i) => verse.min_points + i) : [];
  const canWrite = !!data?.canWrite;

  return (
    <div className="space-y-5 pb-24">
      <DpHeader description="주일 분반 시간에 학생별로 체크하고 반마다 저장합니다." />

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon-lg" aria-label="지난 주" onClick={() => move(() => setDate(shiftDays(date, -7)))}><ChevronLeft /></Button>
          <span className="w-28 text-center font-semibold">{formatSunday(date)}</span>
          <Button variant="outline" size="icon-lg" aria-label="다음 주" onClick={() => move(() => setDate(shiftDays(date, 7)))}><ChevronRight /></Button>
        </div>
        {data && (
          <div className="w-32">
            <select
              aria-label="분반"
              className={selectClass}
              value={String(group)}
              onChange={(e) => {
                const v = e.target.value;
                move(() => setGroup(v === 'all' || v === 'none' ? v : Number(v)));
              }}
            >
              {data.groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
              <option value="all">전체</option>
              {data.groups.length > 0 && <option value="none">반 없음</option>}
            </select>
          </div>
        )}
        {canWrite && (
          <Button variant="outline" size="lg" className="ml-auto" onClick={() => setGranting(true)}>
            <Gift />기타 지급
          </Button>
        )}
      </div>

      {data && !canWrite && (
        <p className="rounded-lg bg-muted p-3 text-sm text-muted-foreground">
          보기만 할 수 있습니다. DP는 어린이부 교사 중 달란트 권한이 있는 분과 관리자가 기록합니다.
        </p>
      )}

      {failed ? (
        <LoadFailed onRetry={load} />
      ) : !data ? (
        <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
      ) : rows.length === 0 ? (
        <p className="rounded-xl border bg-card p-6 text-center text-sm text-muted-foreground">이 반에 학생이 없습니다.</p>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {rows.map((row) => {
            const name = row.student.name;
            return (
              <li key={row.student.id} className="rounded-xl border bg-card p-3 shadow-sm">
                <div className="mb-2 flex items-center gap-2">
                  <span className="font-medium">{name}</span>
                  {row.prefilled && row.values.attendance > 0 && <span className="text-xs text-muted-foreground">출석부에서 가져옴</span>}
                  <span className="ml-auto text-sm font-semibold tabular-nums">{weekTotal(row.values)} DP</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {CHECK_CODES.map((code) => {
                    const rule = ruleFor(data.rules, code);
                    const on = row.values[code] > 0;
                    return (
                      <button
                        key={code}
                        type="button"
                        aria-label={`${name} ${rule?.label ?? code}`}
                        aria-pressed={on}
                        disabled={!canWrite}
                        onClick={() => setValue(row.student.id, code, on ? 0 : rule?.min_points ?? 2)}
                        className={cn(
                          'h-10 rounded-lg border px-3 text-sm font-medium transition-colors disabled:opacity-60',
                          on ? 'border-primary bg-primary text-primary-foreground' : 'bg-background hover:bg-muted'
                        )}
                      >
                        {rule?.label ?? code}
                      </button>
                    );
                  })}
                  <div role="group" aria-label={`${name} 암송`} className="flex items-center gap-1">
                    <span className="px-1 text-sm text-muted-foreground">암송</span>
                    {verseOptions.map((p) => {
                      const on = row.values.verse === p;
                      return (
                        <button
                          key={p}
                          type="button"
                          aria-label={`${name} 암송 ${p}점`}
                          aria-pressed={on}
                          disabled={!canWrite}
                          onClick={() => setValue(row.student.id, 'verse', on ? 0 : p)}
                          className={cn(
                            'size-10 rounded-lg border text-sm font-semibold transition-colors disabled:opacity-60',
                            on ? 'border-primary bg-primary text-primary-foreground' : 'bg-background hover:bg-muted'
                          )}
                        >
                          {p}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {canWrite && rows.length > 0 && (
        <FloatingBar>
          <span className="px-1 text-muted-foreground">{entries.length > 0 ? `바뀐 칸 ${entries.length}개` : '바뀐 칸 없음'}</span>
          <Button size="lg" onClick={handleSave} disabled={busy || entries.length === 0}>
            {busy ? <Loader2 className="animate-spin" /> : <Save />}이 반 저장
          </Button>
        </FloatingBar>
      )}

      {granting && data && (
        <GrantDialog
          students={data.students}
          rules={data.rules}
          date={date}
          onClose={() => setGranting(false)}
          onDone={() => setGranting(false)}
        />
      )}
    </div>
  );
}
