'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Copy, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { DutyPicker } from '@/components/roster/duty-picker';
import { DepartmentSelect, FloatingBar, LoadFailed } from '@/components/roster/shared';
import { Button } from '@/components/ui/button';
import { getWorshipDuties, saveWorshipDuties, type WorshipDutyData } from '@/lib/actions/worship-duty';
import { getKstNow } from '@/lib/date-kst';
import { buildRosterBoard } from '@/lib/roster';
import { cn } from '@/lib/utils';
import {
  diffDuties, DUTY_ROLES, dutyKey, fillFromPreviousMonth, offeringCounts, sundaysOfMonth,
  type DutyMap, type DutyValue,
} from '@/lib/worship-duty';

const GRID = 'md:grid md:grid-cols-[4rem_repeat(5,minmax(0,1fr))] md:items-start md:gap-2';

/** 다가오는 주일이 있는 달을 먼저 보여줍니다. */
function initialMonth(now: Date) {
  const sunday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + ((7 - now.getDay()) % 7));
  return { year: sunday.getFullYear(), month: sunday.getMonth() + 1 };
}

export default function DutiesPage() {
  const [now] = useState(() => getKstNow());
  const [department, setDepartment] = useState('어린이부');
  const [{ year, month }, setPeriod] = useState(() => initialMonth(now));
  const [data, setData] = useState<WorshipDutyData | null>(null);
  const [draft, setDraft] = useState<DutyMap>({});
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const latestRequest = useRef(0);

  // 부서나 달을 빠르게 바꿔도 마지막에 고른 화면만 보여줍니다.
  const load = useCallback(async () => {
    const request = ++latestRequest.current;
    const res = await getWorshipDuties(department, year).catch(() => null);
    if (request !== latestRequest.current) return;
    setFailed(!res?.success);
    setData(res?.data ?? null);
    setDraft(res?.data?.duties ?? {});
  }, [department, year]);

  useEffect(() => {
    void load();
  }, [load]);

  const changes = useMemo(() => (data ? diffDuties(data.duties, draft) : []), [data, draft]);
  const isDirty = changes.length > 0;

  useEffect(() => {
    if (!isDirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [isDirty]);

  const confirmDiscard = () => !isDirty || confirm('저장하지 않은 변경이 있습니다. 버리고 이동할까요?');

  function clearData() {
    setData(null);
    setFailed(false);
  }

  function moveMonth(step: 1 | -1) {
    if (!confirmDiscard()) return;
    const next = new Date(year, month - 1 + step, 1);
    if (next.getFullYear() !== year) clearData();
    else setDraft(data?.duties ?? {});
    setPeriod({ year: next.getFullYear(), month: next.getMonth() + 1 });
  }

  function changeDepartment(next: string) {
    if (!confirmDiscard()) return;
    clearData();
    setDepartment(next);
  }

  function setDuty(key: string, value: DutyValue | null) {
    setDraft((prev) => {
      const next = { ...prev };
      if (value) next[key] = value;
      else delete next[key];
      return next;
    });
  }

  function handleCopy() {
    const filled = fillFromPreviousMonth(draft, year, month);
    const count = diffDuties(draft, filled).length;
    if (count === 0) {
      toast.info('지난달에서 가져올 담당자가 없거나 빈칸이 없습니다.');
      return;
    }
    setDraft(filled);
    toast.success(`${count}칸을 채웠습니다. 확인한 뒤 저장하세요.`);
  }

  async function handleSave() {
    setSaving(true);
    const res = await saveWorshipDuties(department, changes).catch(() => null);
    if (res?.success) {
      toast.success('저장했습니다.');
      await load();
    } else {
      toast.error(res?.error ?? '저장하지 못했습니다. 입력한 내용은 그대로 있습니다.');
    }
    setSaving(false);
  }

  const counts = offeringCounts(draft, year);
  const teachers = (data?.teachers ?? [])
    .map((t) => ({ id: t.id, name: t.name, label: t.name, own: t.department === department }))
    .sort((a, b) => Number(b.own) - Number(a.own));
  const students = buildRosterBoard({
    students: data?.students ?? [], groups: [], members: [], department, year, currentYear: now.getFullYear(), kind: 'class',
  }).unassigned.map((s) => ({
    id: s.id,
    name: s.name,
    label: `${s.name} (${[s.placement.grade, `${counts.get(s.id) ?? 0}회`].filter(Boolean).join(' · ')})`,
  }));

  return (
    <div className={cn('space-y-6', isDirty && 'pb-24')}>
      <div>
        <h1 className="text-2xl font-bold tracking-tight">예배위원</h1>
        <p className="text-sm text-muted-foreground">
          주일마다 예배를 섬기는 사람입니다.{data?.canEdit && ` 학생 이름 옆 숫자는 ${year}년 헌금위원 횟수입니다.`}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <DepartmentSelect value={department} onChange={changeDepartment} />
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon-lg" aria-label="이전 달" disabled={saving} onClick={() => moveMonth(-1)}><ChevronLeft /></Button>
          <span className="w-28 text-center font-semibold">{year}년 {month}월</span>
          <Button variant="outline" size="icon-lg" aria-label="다음 달" disabled={saving} onClick={() => moveMonth(1)}><ChevronRight /></Button>
        </div>
        {data?.canEdit && (
          <Button variant="outline" size="lg" disabled={saving} onClick={handleCopy}><Copy />지난달 설교·축도·광고 가져오기</Button>
        )}
      </div>

      {failed ? (
        <LoadFailed onRetry={load} />
      ) : !data ? (
        <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
      ) : (
        <div className="space-y-3 md:space-y-0 md:divide-y md:rounded-xl md:border md:bg-card md:shadow-sm">
          <div aria-hidden className={cn('hidden px-4 py-3 text-sm font-semibold text-muted-foreground', GRID)}>
            <span>날짜</span>
            {DUTY_ROLES.map((r) => <span key={r.key}>{r.label}</span>)}
          </div>
          {sundaysOfMonth(year, month).map((date) => {
            const day = Number(date.slice(8));
            return (
              <section
                key={`${department}-${date}`}
                aria-label={`${month}월 ${day}일`}
                className={cn(
                  'space-y-2 rounded-xl border bg-card p-4 shadow-sm md:space-y-0 md:rounded-none md:border-x-0 md:border-b-0 md:bg-transparent md:py-3 md:shadow-none',
                  GRID
                )}
              >
                <h2 className="font-semibold md:py-2">{month}/{day}<span className="md:hidden"> 주일</span></h2>
                {DUTY_ROLES.map((r) => {
                  const key = dutyKey(date, r.key);
                  return (
                    <div key={r.key} className="flex min-w-0 items-start gap-2">
                      <span className="w-20 shrink-0 py-2 text-sm text-muted-foreground md:hidden">{r.label}</span>
                      {data.canEdit ? (
                        <DutyPicker
                          label={`${month}월 ${day}일 ${r.label}`}
                          value={draft[key]}
                          source={r.source}
                          teachers={teachers}
                          students={students}
                          disabled={saving}
                          onChange={(value) => setDuty(key, value)}
                        />
                      ) : (
                        <span className="min-w-0 break-words py-2 text-sm">{draft[key]?.name ?? '-'}</span>
                      )}
                    </div>
                  );
                })}
              </section>
            );
          })}
        </div>
      )}

      {isDirty && (
        <FloatingBar>
          <span className="font-semibold">{changes.length}칸 바뀜</span>
          <Button size="lg" disabled={saving} onClick={handleSave}>저장</Button>
          <Button size="lg" variant="ghost" disabled={saving} onClick={() => setDraft(data?.duties ?? {})}>되돌리기</Button>
        </FloatingBar>
      )}
    </div>
  );
}
