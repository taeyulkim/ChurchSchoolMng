'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cancelDp, getDpHistory, spendDp, type DpHistoryEntry } from '@/lib/actions/dp';
import { DP_CANCELABLE_CODES, type DpCode, type WeekStudent } from '@/lib/dp';
import { cn } from '@/lib/utils';

interface HistoryDialogProps {
  student: WeekStudent;
  year: number;
  balance: number;
  today: string;
  canWrite: boolean;
  onClose: () => void;
  onChanged: () => void;
}

const shortDate = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`;

/** 한 학생의 한 해 DP 기록. 기타 지급과 시장 사용은 여기서 취소하고, DP 시장 사용도 여기서 기록한다. */
export function HistoryDialog({ student, year, balance, today, canWrite, onClose, onChanged }: HistoryDialogProps) {
  const [rows, setRows] = useState<DpHistoryEntry[] | null>(null);
  const [points, setPoints] = useState('');
  const [reason, setReason] = useState('');
  const [date, setDate] = useState(today.startsWith(String(year)) ? today : `${year}-12-31`);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current;
    const res = await getDpHistory(student.id, year).catch(() => null);
    if (request !== latest.current) return;
    setRows(res?.success && res.data ? res.data : []);
  }, [student.id, year]);

  useEffect(() => {
    void load();
  }, [load]);

  const canceled = new Set((rows ?? []).map((r) => r.corrects_id).filter((id): id is number => id !== null));

  async function handleUse(e: FormEvent) {
    e.preventDefault();
    const amount = Number(points);
    if (!Number.isInteger(amount) || amount < 1) return setError('쓸 점수를 1 이상으로 적어 주세요.');
    if (amount > balance) return setError(`잔액(${balance} DP)보다 많이 쓸 수 없습니다.`);
    if (!reason.trim()) return setError('무엇에 썼는지 적어 주세요.');
    setBusy(true);
    const res = await spendDp({ studentId: student.id, date, points: amount, reason: reason.trim() }).catch(() => null);
    setBusy(false);
    if (!res?.success) return setError(res?.error ?? '기록하지 못했습니다.');
    toast.success(`${student.name} ${amount} DP 사용 (남은 잔액 ${res.data?.balance ?? 0} DP)`);
    setPoints('');
    setReason('');
    setError(null);
    await load();
    onChanged();
  }

  async function handleCancel(row: DpHistoryEntry) {
    if (!confirm(`'${row.reason}' ${row.points} DP를 취소할까요? 기록은 남고 정정 기록이 더해집니다.`)) return;
    setBusy(true);
    const res = await cancelDp(row.id).catch(() => null);
    setBusy(false);
    if (!res?.success) {
      toast.error(res?.error ?? '취소하지 못했습니다.');
      return;
    }
    await load();
    onChanged();
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{student.name} · {year}년 DP</DialogTitle>
        </DialogHeader>
        <p className={cn('text-sm font-semibold', balance < 0 && 'text-destructive')}>잔액 {balance} DP</p>

        {canWrite && (
          <form onSubmit={handleUse} className="space-y-2 rounded-lg border p-3">
            <p className="text-sm font-medium">DP 시장 사용</p>
            <div className="grid grid-cols-[5rem_1fr] gap-2 sm:grid-cols-[5rem_1fr_9rem]">
              <div className="space-y-1">
                <Label htmlFor="use-points" className="text-xs">쓸 점수</Label>
                <Input id="use-points" type="number" inputMode="numeric" min={1} value={points} onChange={(e) => setPoints(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="use-reason" className="text-xs">내용</Label>
                <Input id="use-reason" value={reason} maxLength={60} placeholder="예: 문구 세트" onChange={(e) => setReason(e.target.value)} />
              </div>
              <div className="col-span-2 space-y-1 sm:col-span-1">
                <Label htmlFor="use-date" className="text-xs">날짜</Label>
                <Input id="use-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              </div>
            </div>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <div className="flex justify-end">
              <Button type="submit" size="lg" disabled={busy}>시장 사용</Button>
            </div>
          </form>
        )}

        {!rows ? (
          <div className="flex justify-center py-6"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
        ) : rows.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">아직 기록이 없습니다.</p>
        ) : (
          <ul className="divide-y text-sm">
            {rows.map((row) => {
              const isCanceled = canceled.has(row.id);
              const cancelable = canWrite && !isCanceled && row.corrects_id === null && row.kind !== 'correct'
                && DP_CANCELABLE_CODES.includes(row.code as DpCode);
              return (
                <li key={row.id} className="flex items-center gap-2 py-2">
                  <span className="w-11 shrink-0 text-muted-foreground tabular-nums">{shortDate(row.activity_date)}</span>
                  <span className={cn('min-w-0 flex-1 break-words', isCanceled && 'text-muted-foreground line-through')}>{row.reason}</span>
                  {isCanceled && <span className="shrink-0 text-xs text-muted-foreground">취소됨</span>}
                  <span className={cn('w-12 shrink-0 text-right font-semibold tabular-nums', row.points < 0 && 'text-destructive')}>
                    {row.points > 0 ? `+${row.points}` : row.points}
                  </span>
                  {cancelable ? (
                    <Button variant="ghost" size="sm" aria-label={`${row.reason} 취소`} disabled={busy} onClick={() => handleCancel(row)}>취소</Button>
                  ) : (
                    <span className="w-11 shrink-0" />
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
