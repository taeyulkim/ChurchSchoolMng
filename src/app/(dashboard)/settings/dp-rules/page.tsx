'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { getDpRules, updateDpRule } from '@/lib/actions/dp';
import type { DpRule } from '@/lib/dp';

type Draft = { label: string; min: string; max: string };

export default function DpRulesPage() {
  const [rules, setRules] = useState<DpRule[] | null>(null);
  const [canEdit, setCanEdit] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [saving, setSaving] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    getDpRules()
      .catch(() => null)
      .then((res) => {
        if (!alive) return;
        const list = res?.success && res.data ? res.data.rules : [];
        setRules(list);
        setCanEdit(!!res?.data?.canEditRules);
        setDrafts(Object.fromEntries(list.map((r) => [r.code, { label: r.label, min: String(r.min_points), max: String(r.max_points) }])));
      });
    return () => {
      alive = false;
    };
  }, []);

  async function save(rule: DpRule) {
    const d = drafts[rule.code];
    setSaving(rule.code);
    const res = await updateDpRule(rule.code, { label: d.label, min_points: Number(d.min), max_points: Number(d.max) }).catch(() => null);
    setSaving(null);
    if (!res?.success) {
      toast.error(res?.error ?? '저장하지 못했습니다.');
      return;
    }
    toast.success(`${d.label} 기준을 저장했습니다. 이미 준 점수는 그대로입니다.`);
    setRules((prev) => prev?.map((r) => (r.code === rule.code ? { ...r, label: d.label.trim(), min_points: Number(d.min), max_points: Number(d.max) } : r)) ?? null);
  }

  const setDraft = (code: string, patch: Partial<Draft>) => setDrafts((prev) => ({ ...prev, [code]: { ...prev[code], ...patch } }));

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <Link href="/settings" className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" />설정
        </Link>
        <h1 className="text-2xl font-bold tracking-tight">DP 기준표</h1>
        <p className="text-sm text-muted-foreground">
          디사이플 포인트 항목별 점수입니다. 범위가 있는 항목(암송 3~5 등)은 줄 때 그 안에서 고릅니다. 바꿔도 이미 준 점수는 그대로입니다.
        </p>
      </div>

      {!rules ? (
        <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
      ) : (
        <ul className="divide-y rounded-xl border bg-card shadow-sm">
          {rules.map((rule) => {
            const d = drafts[rule.code];
            const changed = d && (d.label !== rule.label || Number(d.min) !== rule.min_points || Number(d.max) !== rule.max_points);
            return (
              <li key={rule.code} className="flex flex-wrap items-center gap-2 p-3">
                {canEdit && d ? (
                  <>
                    <Input aria-label={`${rule.label} 이름`} className="min-w-0 basis-full sm:flex-1 sm:basis-40" value={d.label} maxLength={30} onChange={(e) => setDraft(rule.code, { label: e.target.value })} />
                    <Input aria-label={`${rule.label} 최소`} className="w-16" type="number" inputMode="numeric" min={1} max={100} value={d.min} onChange={(e) => setDraft(rule.code, { min: e.target.value })} />
                    <span className="text-muted-foreground">~</span>
                    <Input aria-label={`${rule.label} 최대`} className="w-16" type="number" inputMode="numeric" min={1} max={100} value={d.max} onChange={(e) => setDraft(rule.code, { max: e.target.value })} />
                    <Button size="lg" aria-label={`${rule.label} 저장`} disabled={!changed || saving === rule.code} onClick={() => save(rule)}>저장</Button>
                  </>
                ) : (
                  <>
                    <span className="flex-1">{rule.label}</span>
                    <span className="font-semibold tabular-nums">
                      {rule.min_points === rule.max_points ? rule.min_points : `${rule.min_points}~${rule.max_points}`}
                    </span>
                    <span className="text-sm text-muted-foreground">DP</span>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {rules && !canEdit && <p className="text-sm text-muted-foreground">기준표는 마스터 관리자만 고칠 수 있습니다.</p>}
    </div>
  );
}
