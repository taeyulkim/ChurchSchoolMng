'use client';

import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { selectClass } from '@/components/roster/shared';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { grantDp } from '@/lib/actions/dp';
import { DP_EXTRA_CODES, dpLabel, ruleFor, type DpExtraCode, type DpRule, type WeekStudent } from '@/lib/dp';

interface GrantDialogProps {
  students: WeekStudent[];
  rules: DpRule[];
  date: string;
  onClose: () => void;
  onDone: () => void;
}

const range = (min: number, max: number) => Array.from({ length: max - min + 1 }, (_, i) => min + i);

/** 골든벨·미니퀴즈·초청·MVP·성경학교 완주·직접 입력을 여러 학생에게 한 번에 준다. */
export function GrantDialog({ students, rules, date: defaultDate, onClose, onDone }: GrantDialogProps) {
  const [code, setCode] = useState<DpExtraCode>('goldenbell');
  const rule = ruleFor(rules, code);
  const [points, setPoints] = useState(String(rule?.min_points ?? 1));
  const [date, setDate] = useState(defaultDate);
  const [reason, setReason] = useState('');
  const [selected, setSelected] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function changeCode(next: DpExtraCode) {
    setCode(next);
    setPoints(String(next === 'manual' ? 5 : ruleFor(rules, next)?.min_points ?? 1));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (selected.length === 0) return setError('학생을 한 명 이상 골라 주세요.');
    if (code === 'manual' && !reason.trim()) return setError('직접 입력은 내용을 적어 주세요.');
    setBusy(true);
    const res = await grantDp({ studentIds: selected, date, code, points: Number(points), reason });
    setBusy(false);
    if (!res.success || !res.data) return setError(res.error ?? '지급하지 못했습니다.');
    const skipped = selected.length - res.data.granted;
    toast.success(`${res.data.granted}명에게 ${dpLabel(rules, code)} ${points} DP를 주었습니다.${skipped ? ` (${skipped}명은 이미 받아 건너뜀)` : ''}`);
    onDone();
  }

  const allSelected = selected.length === students.length && students.length > 0;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>기타 지급</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="grant-code">항목</Label>
              <select id="grant-code" className={selectClass} value={code} onChange={(e) => changeCode(e.target.value as DpExtraCode)}>
                {DP_EXTRA_CODES.map((c) => <option key={c} value={c}>{dpLabel(rules, c)}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="grant-points">점수</Label>
              {code === 'manual' || !rule ? (
                <Input id="grant-points" type="number" inputMode="numeric" min={1} max={100} value={points} onChange={(e) => setPoints(e.target.value)} />
              ) : (
                <select id="grant-points" className={selectClass} value={points} onChange={(e) => setPoints(e.target.value)}>
                  {range(rule.min_points, rule.max_points).map((p) => <option key={p} value={p}>{p} DP</option>)}
                </select>
              )}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="grant-date">{code === 'vbs' ? '성경학교 시작일' : '날짜'}</Label>
              <Input id="grant-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="grant-reason">{code === 'manual' ? '내용 (필수)' : '메모 (선택)'}</Label>
              <Input id="grant-reason" value={reason} maxLength={60} onChange={(e) => setReason(e.target.value)} />
            </div>
          </div>
          {code === 'vbs' && (
            <p className="text-xs text-muted-foreground">모든 일정에 참여한 학생에게 성경학교마다 한 번 줍니다. 미션 점수와 따로 들어갑니다.</p>
          )}

          <fieldset className="space-y-2">
            <div className="flex items-center justify-between">
              <legend className="text-sm font-medium">학생 ({selected.length}명)</legend>
              <Button type="button" variant="ghost" size="sm" onClick={() => setSelected(allSelected ? [] : students.map((s) => s.id))}>
                {allSelected ? '모두 해제' : '모두 선택'}
              </Button>
            </div>
            <div className="grid grid-cols-2 gap-1 sm:grid-cols-3">
              {students.map((s) => (
                <label key={s.id} className="flex min-h-10 items-center gap-2 rounded-lg px-2 hover:bg-muted">
                  <input
                    type="checkbox"
                    className="size-4 accent-primary"
                    checked={selected.includes(s.id)}
                    onChange={(e) => setSelected((prev) => (e.target.checked ? [...prev, s.id] : prev.filter((id) => id !== s.id)))}
                  />
                  <span className="truncate text-sm">{s.name}</span>
                </label>
              ))}
            </div>
          </fieldset>

          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="lg" onClick={onClose} disabled={busy}>취소</Button>
            <Button type="submit" size="lg" disabled={busy}>지급</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
