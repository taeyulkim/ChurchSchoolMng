'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Award, ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { DpHeader } from '@/components/dp/dp-tabs';
import { LoadFailed, selectClass } from '@/components/roster/shared';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  cancelMission, cancelPromotion, completeMission, getDpMissions, promote, type DpMissionsData,
} from '@/lib/actions/dp';
import { getKstDateString } from '@/lib/date-kst';
import {
  DP_LEVEL_NAMES, DP_MISSIONS, levelForDate, promotionState, ruleFor,
  type DpLevel, type MissionKey, type MissionTrack, type WeekStudent,
} from '@/lib/dp';
import { cn } from '@/lib/utils';

const MISSION_KEYS: MissionKey[] = ['A', 'B', 'C'];

interface Selected {
  student: WeekStudent;
  mission: MissionKey;
}

export default function DpMissionsPage() {
  const [today] = useState(() => getKstDateString());
  const thisYear = Number(today.slice(0, 4));
  const [year, setYear] = useState(thisYear);
  const [level, setLevel] = useState<DpLevel>(() => levelForDate(today));
  const [group, setGroup] = useState<number | 'all'>('all');
  const [data, setData] = useState<DpMissionsData | null>(null);
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState<Selected | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current;
    const res = await getDpMissions(year).catch(() => null);
    if (request !== latest.current) return;
    setFailed(!res?.success);
    setData(res?.data ?? null);
  }, [year]);

  useEffect(() => {
    void load();
  }, [load]);

  async function run(studentId: number, action: () => Promise<{ success: boolean; error?: string }>, done: string) {
    setBusyId(studentId);
    const res = await action().catch(() => null);
    setBusyId(null);
    if (!res?.success) {
      toast.error(res?.error ?? '처리하지 못했습니다.');
      return false;
    }
    toast.success(done);
    await load();
    return true;
  }

  const missions = DP_MISSIONS.filter((m) => m.level === level);
  const bonus = data ? ruleFor(data.rules, 'challenger')?.min_points ?? 5 : 5;
  const students = data
    ? data.students.filter((s) => group === 'all' || data.members.some((m) => m.group_id === group && m.student_id === s.id))
    : [];

  return (
    <div className="space-y-5">
      <DpHeader description="분기 미션 A·B·C를 완료 처리하고, 2개 이상 마친 학생을 승급식에서 승급합니다." />

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon-lg" aria-label="이전 해" onClick={() => setYear(year - 1)}><ChevronLeft /></Button>
          <span className="w-16 text-center font-semibold">{year}년</span>
          <Button variant="outline" size="icon-lg" aria-label="다음 해" onClick={() => setYear(year + 1)}><ChevronRight /></Button>
        </div>
        <div className="w-24">
          <select aria-label="레벨" className={selectClass} value={level} onChange={(e) => setLevel(Number(e.target.value) as DpLevel)}>
            {([1, 2, 3, 4] as DpLevel[]).map((l) => <option key={l} value={l}>Lv.{l}</option>)}
          </select>
        </div>
        {data && data.groups.length > 0 && (
          <div className="w-28">
            <select aria-label="분반" className={selectClass} value={String(group)} onChange={(e) => setGroup(e.target.value === 'all' ? 'all' : Number(e.target.value))}>
              <option value="all">전체</option>
              {data.groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
          </div>
        )}
      </div>

      <section className="rounded-xl border bg-card p-4 shadow-sm">
        <h2 className="font-semibold">Lv.{level} {DP_LEVEL_NAMES[level]}</h2>
        <ul className="mt-2 grid gap-1 text-sm sm:grid-cols-3">
          {missions.map((m) => (
            <li key={m.mission}><b>미션 {m.mission}</b> {m.name} <span className="text-muted-foreground">{m.points} DP</span></li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-muted-foreground">챌린저 트랙은 +{bonus} DP. 미션 2개 이상 완료하면 승급 대상이 되고, 승급하면 배지와 승급 DP를 받습니다.</p>
      </section>

      {failed ? (
        <LoadFailed onRetry={load} />
      ) : !data ? (
        <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {students.map((student) => {
            const state = promotionState(data.missions, data.promotions, student.id, level);
            return (
              <li key={student.id} className="rounded-xl border bg-card p-3 shadow-sm">
                <div className="mb-2 flex items-center gap-2">
                  <span className="font-medium">{student.name}</span>
                  {state.status === 'promoted' ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
                      <Award className="size-3.5" />Lv.{level} 승급
                    </span>
                  ) : state.status === 'eligible' ? (
                    <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">승급 대상</span>
                  ) : (
                    <span className="text-xs text-muted-foreground">{state.done}/3</span>
                  )}
                  {data.canPromote && state.status === 'eligible' && (
                    <Button
                      size="sm"
                      className="ml-auto"
                      aria-label={`${student.name} 승급`}
                      disabled={busyId === student.id}
                      onClick={() => run(student.id, () => promote({ studentId: student.id, year, level, date: today.startsWith(String(year)) ? today : `${year}-12-31` }), `${student.name} Lv.${level} 승급!`)}
                    >
                      승급
                    </Button>
                  )}
                  {data.canPromote && state.status === 'promoted' && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="ml-auto text-muted-foreground"
                      disabled={busyId === student.id}
                      onClick={() => confirm(`${student.name}의 Lv.${level} 승급을 취소할까요? 승급 DP도 정정됩니다.`)
                        && run(student.id, () => cancelPromotion({ studentId: student.id, year, level }), '승급을 취소했습니다.')}
                    >
                      승급 취소
                    </Button>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {MISSION_KEYS.map((key) => {
                    const done = data.missions.find((m) => m.student_id === student.id && m.level === level && m.mission === key);
                    return (
                      <button
                        key={key}
                        type="button"
                        aria-label={`${student.name} 미션 ${key}`}
                        aria-pressed={!!done}
                        onClick={() => setSelected({ student, mission: key })}
                        className={cn(
                          'flex h-12 flex-col items-center justify-center rounded-lg border text-sm font-semibold transition-colors',
                          done ? 'border-primary bg-primary text-primary-foreground' : 'bg-background hover:bg-muted'
                        )}
                      >
                        {key}
                        <span className="text-[11px] font-normal opacity-80">{done ? (done.track === 'challenger' ? '챌린저' : '베이직') : '미완료'}</span>
                      </button>
                    );
                  })}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {selected && data && (
        <MissionDialog
          key={`${selected.student.id}-${selected.mission}`}
          selected={selected}
          year={year}
          level={level}
          today={today}
          bonus={bonus}
          canWrite={data.canWrite}
          done={data.missions.find((m) => m.student_id === selected.student.id && m.level === level && m.mission === selected.mission) ?? null}
          onClose={() => setSelected(null)}
          onComplete={async (track, date) => {
            const ok = await run(selected.student.id, () => completeMission({
              studentId: selected.student.id, year, level, mission: selected.mission, track,
              points: missions.find((m) => m.mission === selected.mission)?.points ?? 15, date,
            }), `${selected.student.name} 미션 ${selected.mission} 완료`);
            if (ok) setSelected(null);
          }}
          onCancel={async () => {
            const ok = await run(selected.student.id, () => cancelMission({ studentId: selected.student.id, year, level, mission: selected.mission }), '완료를 취소했습니다.');
            if (ok) setSelected(null);
          }}
        />
      )}
    </div>
  );
}

function MissionDialog({ selected, year, level, today, bonus, canWrite, done, onClose, onComplete, onCancel }: {
  selected: Selected;
  year: number;
  level: DpLevel;
  today: string;
  bonus: number;
  canWrite: boolean;
  done: DpMissionsData['missions'][number] | null;
  onClose: () => void;
  onComplete: (track: MissionTrack, date: string) => Promise<void>;
  onCancel: () => Promise<void>;
}) {
  const mission = DP_MISSIONS.find((m) => m.level === level && m.mission === selected.mission);
  const [track, setTrack] = useState<MissionTrack>('basic');
  const [date, setDate] = useState(today.startsWith(String(year)) ? today : `${year}-01-01`);
  const [busy, setBusy] = useState(false);

  async function wrap(action: () => Promise<void>) {
    setBusy(true);
    await action();
    setBusy(false);
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{selected.student.name} · Lv.{level} 미션 {selected.mission}</DialogTitle>
        </DialogHeader>
        <p className="text-sm">{mission?.name} <span className="text-muted-foreground">{mission?.points} DP</span></p>
        {done ? (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">{done.completed_on} 완료 · {done.track === 'challenger' ? `챌린저(+${bonus})` : '베이직'}</p>
            {canWrite && (
              <div className="flex justify-end gap-2">
                <Button variant="outline" size="lg" onClick={onClose} disabled={busy}>닫기</Button>
                <Button variant="destructive" size="lg" disabled={busy} onClick={() => wrap(onCancel)}>완료 취소</Button>
              </div>
            )}
          </div>
        ) : !canWrite ? (
          <p className="text-sm text-muted-foreground">아직 완료하지 않았습니다.</p>
        ) : (
          <div className="space-y-4">
            <fieldset className="grid grid-cols-2 gap-2">
              <legend className="sr-only">트랙</legend>
              {(['basic', 'challenger'] as MissionTrack[]).map((t) => (
                <label key={t} className={cn('flex min-h-11 items-center gap-2 rounded-lg border px-3 text-sm', track === t && 'border-primary bg-primary/5')}>
                  <input type="radio" name="track" className="accent-primary" checked={track === t} onChange={() => setTrack(t)} />
                  {t === 'basic' ? '베이직' : `챌린저 (+${bonus})`}
                </label>
              ))}
            </fieldset>
            <div className="space-y-1.5">
              <Label htmlFor="mission-date">완료일</Label>
              <Input id="mission-date" type="date" value={date} min={`${year}-01-01`} max={`${year}-12-31`} onChange={(e) => setDate(e.target.value)} />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="lg" onClick={onClose} disabled={busy}>취소</Button>
              <Button size="lg" disabled={busy || !date} onClick={() => wrap(() => onComplete(track, date))}>완료 처리</Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
