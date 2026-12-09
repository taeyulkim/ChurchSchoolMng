'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { format } from 'date-fns';
import { ArrowLeft, Copy, KeyRound, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { createExportKey, listExportKeys, revokeExportKey, type ExportKeyRow } from '@/lib/actions/export-keys';

const SETUP_COMMAND = 'python C:\\Project\\교회학교\\tools\\fetch_week.py --setup';
const when = (iso: string) => format(new Date(iso), 'yyyy-MM-dd HH:mm');

export default function ExportKeysPage() {
  const [keys, setKeys] = useState<ExportKeyRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [label, setLabel] = useState('이 PC');
  const [busy, setBusy] = useState(false);
  const [setup, setSetup] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const reload = () => setVersion((v) => v + 1);

  useEffect(() => {
    let alive = true;
    listExportKeys()
      .catch(() => null)
      .then((res) => {
        if (!alive) return;
        setKeys(res?.success ? (res.data ?? []) : []);
        setError(res?.success ? null : (res?.error ?? '키 목록을 불러오지 못했습니다.'));
      });
    return () => {
      alive = false;
    };
  }, [version]);

  async function create() {
    setBusy(true);
    const res = await createExportKey(label).catch(() => null);
    setBusy(false);
    if (!res?.success || !res.data) {
      toast.error(res?.error ?? '키를 만들지 못했습니다.');
      return;
    }
    setSetup(res.data.setup);
    reload();
  }

  async function revoke(row: ExportKeyRow) {
    if (!window.confirm(`'${row.label}' 키를 끊을까요? 이 키를 쓰는 PC는 더 이상 자료를 읽지 못합니다.`)) return;
    const res = await revokeExportKey(row.id).catch(() => null);
    if (!res?.success) {
      toast.error(res?.error ?? '키를 끊지 못했습니다.');
      return;
    }
    toast.success(`'${row.label}' 키를 끊었습니다.`);
    reload();
  }

  async function copy() {
    if (!setup) return;
    try {
      await navigator.clipboard.writeText(setup);
      toast.success('복사했습니다.');
    } catch {
      toast.error('복사하지 못했습니다. 글자를 직접 선택해 복사해 주세요.');
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <Link href="/settings" className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" />설정
        </Link>
        <h1 className="text-2xl font-bold tracking-tight">제작 도구 키</h1>
        <p className="text-sm text-muted-foreground">
          PC의 주보·예배 화면 제작 프로그램이 한 주 자료(계획, 예배위원, 분반 명단, 생일, 일정)를 읽어 갈 때 쓰는 키입니다.
          이 키로는 한 주 묶음을 읽기만 할 수 있고, 보호자 연락처 같은 개인정보는 나가지 않습니다.
        </p>
      </div>

      {!keys ? (
        <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
      ) : error ? (
        <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">{error}</p>
      ) : (
        <>
          {setup ? (
            <section aria-label="새 설정 문자열" className="space-y-3 rounded-xl border border-primary/40 bg-primary/5 p-4">
              <p className="font-semibold">설정 문자열 (지금 한 번만 보입니다)</p>
              <ol className="list-decimal space-y-1 pl-5 text-sm">
                <li>제작할 PC에서 PowerShell을 열고 <code className="break-all rounded bg-muted px-1">{SETUP_COMMAND}</code> 를 실행합니다.</li>
                <li>아래 문자열을 복사해 붙여넣고 Enter를 누릅니다.</li>
              </ol>
              <textarea
                readOnly
                aria-label="설정 문자열"
                value={setup}
                onFocus={(e) => e.currentTarget.select()}
                className="h-24 w-full resize-none break-all rounded-lg border bg-background p-2 font-mono text-xs"
              />
              <div className="flex flex-wrap gap-2">
                <Button onClick={copy}><Copy className="h-4 w-4" />복사</Button>
                <Button variant="outline" onClick={() => setSetup(null)}>다 붙여넣었어요</Button>
              </div>
            </section>
          ) : (
            <section className="flex flex-wrap items-end gap-2 rounded-xl border bg-card p-4 shadow-sm">
              <label className="min-w-0 flex-1 basis-48 space-y-1 text-sm">
                <span className="font-medium">키 이름</span>
                <Input aria-label="키 이름" value={label} maxLength={40} onChange={(e) => setLabel(e.target.value)} />
              </label>
              <Button size="lg" disabled={busy || !label.trim()} onClick={create}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}키 만들기
              </Button>
            </section>
          )}

          {keys.length === 0 ? (
            <p className="text-center text-sm text-muted-foreground">아직 만든 키가 없습니다.</p>
          ) : (
            <ul className="divide-y rounded-xl border bg-card shadow-sm">
              {keys.map((row) => (
                <li key={row.id} className="flex flex-wrap items-center gap-2 p-3">
                  <div className="min-w-0 flex-1">
                    <p className={row.revoked_at ? 'font-medium text-muted-foreground line-through' : 'font-medium'}>{row.label}</p>
                    <p className="text-xs text-muted-foreground">
                      만든 날 {when(row.created_at)} · {row.last_used_at ? `마지막 사용 ${when(row.last_used_at)}` : '아직 안 씀'}
                    </p>
                  </div>
                  {row.revoked_at ? (
                    <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">끊김</span>
                  ) : (
                    <Button variant="outline" aria-label={`${row.label} 끊기`} onClick={() => revoke(row)}>끊기</Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
