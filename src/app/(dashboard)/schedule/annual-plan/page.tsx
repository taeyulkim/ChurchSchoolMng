'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { ArrowLeft, ChevronLeft, ChevronRight, Download, FileSpreadsheet, Loader2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { DepartmentSelect, LoadFailed } from '@/components/roster/shared';
import { Button } from '@/components/ui/button';
import { applyAnnualPlan, getAnnualPlan, type AnnualPlanData } from '@/lib/actions/annual-plan';
import { buildTemplate, diffPlan, eventKey, readPlanWorkbook, type ParsedPlan } from '@/lib/annual-plan';
import { getKstNow } from '@/lib/date-kst';
import { defaultRosterYear } from '@/lib/roster';

function readFile(file: File): Promise<ArrayBuffer> {
  if (typeof file.arrayBuffer === 'function') return file.arrayBuffer();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(file);
  });
}

export default function AnnualPlanPage() {
  const [now] = useState(() => getKstNow());
  const [department, setDepartment] = useState('어린이부');
  const [year, setYear] = useState(() => defaultRosterYear(now));
  const [data, setData] = useState<AnnualPlanData | null>(null);
  const [failed, setFailed] = useState(false);
  const [parsed, setParsed] = useState<(ParsedPlan & { fileName: string }) | null>(null);
  const [remove, setRemove] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const latestRequest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latestRequest.current;
    const res = await getAnnualPlan(department, year).catch(() => null);
    if (request !== latestRequest.current) return;
    setFailed(!res?.success);
    setData(res?.data ?? null);
  }, [department, year]);

  useEffect(() => {
    void load();
  }, [load]);

  function changeScope(change: () => void) {
    change();
    setData(null);
    setFailed(false);
    setParsed(null);
    setRemove([]);
  }

  async function handleFile(file: File | undefined) {
    if (!file) return;
    try {
      const workbook = XLSX.read(await readFile(file), { type: 'array' });
      setParsed({ ...readPlanWorkbook(workbook, year), fileName: file.name });
      setRemove([]);
    } catch {
      toast.error('엑셀 파일을 읽지 못했습니다. 내려받은 양식으로 저장한 파일인지 확인해 주세요.');
    } finally {
      if (fileInput.current) fileInput.current.value = '';
    }
  }

  const preview = data && parsed ? diffPlan(data.current, parsed) : null;
  const toSave = preview?.items.filter((i) => i.status !== 'same') ?? [];
  const saveKeys = new Set(toSave.map((i) => `${i.kind}:${i.key}`));
  const actionCount = toSave.length + remove.length;

  async function handleApply() {
    if (!parsed || !preview) return;
    setBusy(true);
    const res = await applyAnnualPlan({
      department,
      year,
      weekly: parsed.weekly.filter((w) => saveKeys.has(`weekly:${w.plan_date}`)),
      events: parsed.events.filter((e) => saveKeys.has(`event:${eventKey(e)}`)),
      remove: preview.missing.filter((m) => remove.includes(`${m.kind}:${m.key}`)).map(({ kind, key }) => ({ kind, key })),
    }).catch(() => null);
    if (res?.success && res.data) {
      toast.success(`${res.data.saved}건 등록${res.data.removed ? `, ${res.data.removed}건 삭제` : ''}했습니다.`);
      setParsed(null);
      setRemove([]);
      await load();
    } else {
      toast.error(res?.error ?? '등록하지 못했습니다. 미리보기는 그대로 있습니다.');
    }
    setBusy(false);
  }

  const changed = preview?.items.filter((i) => i.status === 'changed') ?? [];
  const added = preview?.items.filter((i) => i.status === 'new') ?? [];

  return (
    <div className="space-y-6">
      <div>
        <Link href="/schedule" className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" />일정 관리
        </Link>
        <h1 className="text-2xl font-bold tracking-tight">연간 교육계획</h1>
        <p className="text-sm text-muted-foreground">양식을 채워 올리면 주일 예배와 행사가 일정에 등록됩니다. 다시 올리면 같은 날짜를 찾아 고칩니다.</p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <DepartmentSelect value={department} onChange={(d) => changeScope(() => setDepartment(d))} />
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon-lg" aria-label="이전 해" onClick={() => changeScope(() => setYear(year - 1))}><ChevronLeft /></Button>
          <span className="w-20 text-center font-semibold">{year}년</span>
          <Button variant="outline" size="icon-lg" aria-label="다음 해" onClick={() => changeScope(() => setYear(year + 1))}><ChevronRight /></Button>
        </div>
      </div>

      {failed ? (
        <LoadFailed onRetry={load} />
      ) : !data ? (
        <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
      ) : !data.canManage ? (
        <p className="rounded-xl border bg-card p-6 text-sm text-muted-foreground shadow-sm">
          연간 교육계획은 관리자와 마스터 관리자만 올릴 수 있습니다. 등록된 일정은 일정 관리에서 보실 수 있습니다.
        </p>
      ) : (
        <>
          <section className="space-y-3 rounded-xl border bg-card p-4 shadow-sm">
            <p className="text-sm">
              지금 등록된 {year}년 {department} 계획: 주일 <b>{data.current.weekly.length}주</b> · 행사 <b>{data.current.events.length}건</b>
            </p>
            <p className="text-sm text-muted-foreground">일정은 로그인하지 않아도 보입니다. 파일에 사람 이름을 적지 마세요.</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="lg" onClick={() => XLSX.writeFile(buildTemplate(year), `${year}_${department}_연간교육계획_양식.xlsx`)}>
                <Download />양식 내려받기
              </Button>
              <Button size="lg" onClick={() => fileInput.current?.click()} disabled={busy}><Upload />파일 올리기</Button>
              <input
                ref={fileInput}
                type="file"
                accept=".xlsx,.xls"
                aria-label="엑셀 파일 선택"
                className="sr-only"
                onChange={(e) => handleFile(e.target.files?.[0])}
              />
            </div>
          </section>

          {parsed && preview && (
            <section aria-label="미리보기" className="space-y-4 rounded-xl border bg-card p-4 shadow-sm">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <FileSpreadsheet className="h-4 w-4" />{parsed.fileName}
              </div>
              <p className="font-semibold">
                새로 등록 {preview.counts.new}건 · 바뀜 {preview.counts.changed}건 · 그대로 {preview.counts.same}건 · 오류 {parsed.errors.length}건
              </p>

              {parsed.errors.length > 0 && (
                <ul role="alert" className="space-y-1 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
                  {parsed.errors.map((e) => (
                    <li key={`${e.sheet}-${e.row}-${e.message}`}>{e.row ? `${e.sheet} ${e.row}행: ` : ''}{e.message}</li>
                  ))}
                </ul>
              )}

              {changed.length > 0 && (
                <section aria-label="바뀜" className="space-y-2">
                  <h2 className="text-sm font-semibold">바뀜 <span className="font-normal text-muted-foreground">(앱의 현재 값 → 파일 값)</span></h2>
                  <ul className="space-y-2 text-sm">
                    {changed.map((item) => (
                      <li key={`${item.kind}:${item.key}`} className="rounded-lg border p-3">
                        <p className="font-medium">{item.label}</p>
                        {item.fields.map((f) => (
                          <p key={f.label} className="break-words text-muted-foreground">
                            {f.label}: <span className="line-through">{f.before}</span> → <span className="text-foreground">{f.after}</span>
                          </p>
                        ))}
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {preview.missing.length > 0 && (
                <section aria-label="파일에 없음" className="space-y-2">
                  <h2 className="text-sm font-semibold">파일에 없음 <span className="font-normal text-muted-foreground">(체크한 것만 앱에서 지웁니다)</span></h2>
                  <ul className="space-y-1 text-sm">
                    {preview.missing.map((m) => {
                      const id = `${m.kind}:${m.key}`;
                      return (
                        <li key={id}>
                          <label className="flex min-h-10 items-center gap-3 rounded-lg px-2 hover:bg-muted">
                            <input
                              type="checkbox"
                              className="size-4 accent-primary"
                              aria-label={`${m.label} 지우기`}
                              checked={remove.includes(id)}
                              onChange={(e) => setRemove((prev) => (e.target.checked ? [...prev, id] : prev.filter((r) => r !== id)))}
                            />
                            {m.label}
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              )}

              {added.length > 0 && (
                <details className="text-sm">
                  <summary className="cursor-pointer font-semibold">새로 등록 {added.length}건 보기</summary>
                  <ul className="mt-2 columns-1 gap-4 sm:columns-2">
                    {added.map((item) => <li key={`${item.kind}:${item.key}`} className="break-words py-0.5">{item.label}</li>)}
                  </ul>
                </details>
              )}

              <div className="flex flex-wrap justify-end gap-2 border-t pt-4">
                <Button variant="outline" size="lg" disabled={busy} onClick={() => setParsed(null)}>취소</Button>
                <Button size="lg" disabled={busy || actionCount === 0} onClick={handleApply}>
                  {busy && <Loader2 className="animate-spin" />}
                  {parsed.errors.length > 0 ? '오류를 뺀 ' : ''}{toSave.length}건 등록{remove.length > 0 ? ` · ${remove.length}건 삭제` : ''}
                </Button>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
