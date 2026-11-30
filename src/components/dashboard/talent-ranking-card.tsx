'use client';

import { useState } from 'react';
import { Trophy, Maximize2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { RankedBarChart, type RankedBarItem } from '@/components/charts/ranked-bar-chart';

export interface TalentRankingEntry {
  name: string;
  department: string;
  balance: number;
  earnedRecent: number;
  earnedYear: number;
}

type Period = 'recent' | 'year' | 'balance';

const PERIODS: { key: Period; label: string; description: string; empty: string }[] = [
  {
    key: 'recent',
    label: '최근 4주',
    description: '최근 4주 동안 받은 달란트 (정정한 달란트는 뺍니다)',
    empty: '최근 4주 동안 받은 달란트가 없습니다.',
  },
  {
    key: 'year',
    label: '올해',
    description: '올해 받은 달란트 (정정한 달란트는 뺍니다)',
    empty: '올해 받은 달란트가 없습니다.',
  },
  {
    key: 'balance',
    label: '현재 잔액',
    description: '지금 남아 있는 달란트 (사용하면 줄어듭니다)',
    empty: '남아 있는 달란트가 없습니다.',
  },
];

const TOP_COUNT = 8;

function valueOf(s: TalentRankingEntry, period: Period): number {
  if (period === 'recent') return s.earnedRecent;
  if (period === 'year') return s.earnedYear;
  return s.balance;
}

function rank(students: TalentRankingEntry[], period: Period): RankedBarItem[] {
  return students
    .map((s) => ({ label: s.name, sublabel: s.department, value: valueOf(s, period) }))
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label, 'ko'));
}

/**
 * 대시보드 '학생별 달란트 획득 순위' 카드.
 * 기본은 최근 4주 동안 받은 달란트 순위입니다. 올해 받은 달란트, 현재 잔액으로 바꿔 볼 수 있습니다.
 * 상위 학생만 보여주고, 전체보기로 받은 달란트가 없는 학생까지 모두 확인할 수 있습니다.
 */
export function TalentRankingCard({ students }: { students: TalentRankingEntry[] }) {
  const [period, setPeriod] = useState<Period>('recent');
  const [isOpen, setIsOpen] = useState(false);

  const current = PERIODS.find((p) => p.key === period)!;
  const allItems = rank(students, period);
  const topItems = allItems.filter((item) => item.value > 0).slice(0, TOP_COUNT);

  return (
    <div className="rounded-2xl border bg-card shadow-sm">
      <div className="flex items-start justify-between gap-2 p-5 pb-2">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold flex items-center gap-2">
            <Trophy className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            학생별 달란트 획득 순위
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">{current.description}</p>
        </div>
        {allItems.length > topItems.length && (
          <Button variant="ghost" size="sm" className="shrink-0 text-xs" onClick={() => setIsOpen(true)}>
            <Maximize2 className="mr-1.5 h-3.5 w-3.5" />
            전체보기
          </Button>
        )}
      </div>

      <div role="group" aria-label="순위 기준" className="flex gap-1.5 px-5 pt-1">
        {PERIODS.map((p) => (
          <button
            key={p.key}
            type="button"
            aria-pressed={period === p.key}
            onClick={() => setPeriod(p.key)}
            className={`h-8 rounded-full border px-3 text-xs font-medium transition-colors ${
              period === p.key
                ? 'border-emerald-600 bg-emerald-600 text-white dark:border-emerald-500 dark:bg-emerald-500 dark:text-emerald-950'
                : 'border-border text-muted-foreground hover:bg-muted'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      <div className="p-5 pt-4">
        {topItems.length > 0 ? (
          <RankedBarChart data={topItems} color="var(--color-emerald-500)" valueSuffix="개" />
        ) : (
          <p className="py-8 text-center text-sm text-muted-foreground">{current.empty}</p>
        )}
      </div>

      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle>학생별 달란트 순위 ({current.label})</DialogTitle>
            <DialogDescription>{current.description} · 전체 {allItems.length}명</DialogDescription>
          </DialogHeader>
          <div className="max-h-[60vh] overflow-y-auto pr-1">
            <RankedBarChart data={allItems} color="var(--color-emerald-500)" valueSuffix="개" />
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
