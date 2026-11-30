'use client';

import { useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';

import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { grantTalentToMany } from '@/lib/actions/talent';
import { Database } from '@/lib/supabase/database.types';
import type { RuleCategory, TalentRule } from '@/lib/talent-categories';
import { ChipButton } from '@/components/talent/talent-passbook-dialog';
import { ACTIVE_DEPARTMENTS } from '@/lib/departments';

type StudentRow = Database['public']['Tables']['students']['Row'];
type BulkItem = Exclude<RuleCategory, 'attendance'> | 'other';

const DEPARTMENTS = ['전체', ...ACTIVE_DEPARTMENTS];

interface TalentBulkGrantDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  students: StudentRow[];
  rules: TalentRule[];
  /** 오늘 출석 처리된 학생 id */
  presentIds: Set<number>;
  initialDepartment: string;
  initialOnlyPresent: boolean;
  onDone: () => void;
}

export function TalentBulkGrantDialog({ open, onOpenChange, ...bodyProps }: TalentBulkGrantDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[calc(100%-1rem)] p-3 sm:max-w-[520px] sm:p-4 max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>달란트 일괄 부여</DialogTitle>
          <DialogDescription>
            항목을 고르고 부여할 학생을 선택하세요. 출석 달란트는 출석 체크 화면에서 부여합니다.
          </DialogDescription>
        </DialogHeader>
        {open && <BulkBody {...bodyProps} onClose={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

type BodyProps = Omit<TalentBulkGrantDialogProps, 'open' | 'onOpenChange'> & { onClose: () => void };

function BulkBody({ students, rules, presentIds, initialDepartment, initialOnlyPresent, onDone, onClose }: BodyProps) {
  const [item, setItem] = useState<BulkItem | null>(null);
  const [etcAmount, setEtcAmount] = useState('');
  const [etcMemo, setEtcMemo] = useState('');
  const [department, setDepartment] = useState(initialDepartment);
  const [onlyPresent, setOnlyPresent] = useState(initialOnlyPresent);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [isSubmitting, setIsSubmitting] = useState(false);

  const grantableRules = rules.filter((r) => r.category !== 'attendance');

  const candidates = useMemo(
    () =>
      students.filter(
        (s) => (department === '전체' || s.department === department) && (!onlyPresent || presentIds.has(s.id))
      ),
    [students, department, onlyPresent, presentIds]
  );

  // 부서/필터를 바꿔 목록에서 사라진 학생은 선택에서 자동으로 제외됩니다.
  const chosen = candidates.filter((s) => selected.has(s.id));
  const allSelected = candidates.length > 0 && chosen.length === candidates.length;

  const etcValue = parseInt(etcAmount, 10) || 0;
  const perStudent =
    item === 'other' ? etcValue : (grantableRules.find((r) => r.category === item)?.amount ?? 0);
  const itemLabel = item === 'other' ? '기타' : (grantableRules.find((r) => r.category === item)?.label ?? '');
  const canSubmit = item !== null && perStudent > 0 && chosen.length > 0 && !isSubmitting;

  const toggle = (id: number) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const toggleAll = () =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (allSelected) candidates.forEach((s) => next.delete(s.id));
      else candidates.forEach((s) => next.add(s.id));
      return next;
    });

  const handleSubmit = async () => {
    if (!item) return;
    setIsSubmitting(true);
    try {
      const res = await grantTalentToMany(
        chosen.map((s) => s.id),
        item === 'other' ? { category: 'other', amount: etcValue, memo: etcMemo } : { category: item }
      );
      if (!res.success) {
        toast.error(res.error || '달란트 부여 중 오류가 발생했습니다.');
        return;
      }
      toast.success(`${res.data?.count ?? chosen.length}명에게 ${itemLabel} ${res.data?.perStudent ?? perStudent}달란트씩 부여했습니다.`);
      onDone();
      onClose();
    } catch {
      toast.error('시스템 오류가 발생했습니다.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-w-0 space-y-4">
      <div className="space-y-2">
        <p className="text-sm font-semibold">1. 항목 선택</p>
        <div className="grid grid-cols-3 gap-2">
          {grantableRules.map((rule) => (
            <ChipButton
              key={rule.category}
              label={rule.label}
              sub={`+${rule.amount}`}
              pressed={item === rule.category}
              onClick={() => setItem(rule.category as BulkItem)}
            />
          ))}
          <ChipButton label="기타" sub="직접 입력" pressed={item === 'other'} onClick={() => setItem('other')} />
        </div>
        {item === 'other' && (
          <div className="grid grid-cols-[96px_1fr] gap-2">
            <Input
              type="number"
              min={1}
              placeholder="수량"
              value={etcAmount}
              onChange={(e) => setEtcAmount(e.target.value)}
            />
            <Input
              type="text"
              placeholder="사유 (예: 특송 참여)"
              value={etcMemo}
              onChange={(e) => setEtcMemo(e.target.value)}
            />
          </div>
        )}
      </div>

      <div className="space-y-2">
        <p className="text-sm font-semibold">2. 학생 선택</p>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Select value={department} onValueChange={(val) => val && setDepartment(val)}>
            <SelectTrigger className="w-full sm:w-[140px]">
              <SelectValue placeholder="부서 선택" />
            </SelectTrigger>
            <SelectContent>
              {DEPARTMENTS.map((dept) => (
                <SelectItem key={dept} value={dept}>
                  {dept === '전체' ? '전체 부서' : dept}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="flex items-center gap-2">
            <Checkbox
              id="bulk-only-present"
              checked={onlyPresent}
              onCheckedChange={(checked) => setOnlyPresent(checked === true)}
            />
            <label htmlFor="bulk-only-present" className="cursor-pointer select-none text-sm">
              오늘 출석자만 <span className="text-xs text-muted-foreground">({presentIds.size}명)</span>
            </label>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border">
          <div className="flex items-center justify-between border-b bg-muted/30 px-3 py-2">
            <div
              role="button"
              tabIndex={0}
              className="flex cursor-pointer select-none items-center gap-2 text-sm font-medium"
              onClick={toggleAll}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  toggleAll();
                }
              }}
            >
              <Checkbox checked={allSelected} className="pointer-events-none" tabIndex={-1} aria-hidden />
              전체 선택
            </div>
            <span className="text-xs text-muted-foreground tabular-nums">
              <b className="text-foreground">{chosen.length}</b> / {candidates.length}명
            </span>
          </div>
          <div className="max-h-[36vh] divide-y overflow-y-auto">
            {candidates.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                {onlyPresent && presentIds.size === 0
                  ? '오늘 출석 기록이 없습니다. 출석 체크에서 출석을 먼저 저장해주세요.'
                  : '조건에 맞는 학생이 없습니다.'}
              </p>
            ) : (
              candidates.map((student) => {
                const isChosen = selected.has(student.id);
                return (
                  <div
                    key={student.id}
                    role="button"
                    tabIndex={0}
                    className={cn(
                      'flex cursor-pointer select-none items-center gap-3 px-3 py-2.5 transition-colors hover:bg-muted/30',
                      isChosen && 'bg-primary/5'
                    )}
                    onClick={() => toggle(student.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        toggle(student.id);
                      }
                    }}
                  >
                    <Checkbox checked={isChosen} className="pointer-events-none" tabIndex={-1} aria-hidden />
                    <span className="min-w-0 flex-1 truncate font-medium">{student.name}</span>
                    <Badge variant="secondary" className="h-4 shrink-0 border-0 bg-muted px-1.5 py-0 text-[10px] text-muted-foreground">
                      {student.department}
                    </Badge>
                    <span className="w-12 shrink-0 text-right text-xs tabular-nums text-muted-foreground">
                      {(student.total_talents || 0).toLocaleString()}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
        <p className="min-w-0 text-sm text-muted-foreground">
          {item && perStudent > 0 && chosen.length > 0 ? (
            <>
              <b className="text-foreground">
                {itemLabel} +{perStudent} × {chosen.length}명
              </b>{' '}
              = <b className="text-foreground">{perStudent * chosen.length}</b>달란트
            </>
          ) : (
            '항목과 학생을 선택하세요'
          )}
        </p>
        <Button
          onClick={handleSubmit}
          disabled={!canSubmit}
          className="w-full shrink-0 bg-emerald-600 font-bold hover:bg-emerald-700 sm:w-auto"
        >
          {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {chosen.length > 0 && item ? `${chosen.length}명에게 부여하기` : '부여하기'}
        </Button>
      </div>
    </div>
  );
}
