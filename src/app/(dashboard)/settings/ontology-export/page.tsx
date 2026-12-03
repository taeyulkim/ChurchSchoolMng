'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { Loader2, ShieldAlert, Download, AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import { toast } from 'sonner';
import JSZip from 'jszip';
import { saveAs } from 'file-saver';

import { Button } from '@/components/ui/button';
import {
  getOntologyPreview,
  setTeacherGender,
  downloadOntologyExport,
  type OntologyConsent,
  type OntologyPreview,
  type TeacherGender,
} from '@/lib/actions/ontology';
import { isMasterAdmin } from '@/lib/actions/user';
import { utf8WithBom } from '@/lib/ontology-export';

const GENDER_LABEL: Record<TeacherGender, string> = { male: '남', female: '여' };

const CONSENT_OPTIONS: { value: OntologyConsent; label: string; hint: string }[] = [
  { value: 'N', label: '모두 N', hint: '동의 확인 전 (기본)' },
  { value: 'Y', label: '모두 Y', hint: '동의 확인을 마친 경우' },
];

const ISSUE_TITLE: Record<string, string> = {
  CONSENT_NOT_CONFIRMED: '개인정보동의',
  TEACHER_GENDER_MISSING: '교사 성별',
  GRADE_UNKNOWN: '학년을 알 수 없는 학생',
  BIRTH_DATE_MISSING: '생년월일이 없는 학생',
  REGISTERED_DATE_MISSING: '등록일을 알 수 없음',
};

export default function OntologyExportPage() {
  const [isMaster, setIsMaster] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [consent, setConsent] = useState<OntologyConsent>('N');
  const [preview, setPreview] = useState<OntologyPreview | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  // 값을 바꾸는 사이 늦게 도착한 응답이 최신 화면을 덮어쓰지 않게 합니다.
  const requestSeq = useRef(0);

  const loadPreview = useCallback(async (nextYear: number, nextConsent: OntologyConsent) => {
    const seq = ++requestSeq.current;
    const res = await getOntologyPreview(nextYear, nextConsent);
    if (seq !== requestSeq.current) return;
    if (res.success && res.data) {
      setPreview(res.data);
    } else {
      toast.error(res.error || '내보낼 내용을 불러오지 못했습니다.');
    }
  }, []);

  useEffect(() => {
    async function init() {
      const masterCheck = await isMasterAdmin();
      setIsMaster(masterCheck);
      if (masterCheck) await loadPreview(year, consent);
      setIsLoading(false);
    }
    init();
    // 처음 한 번만 불러옵니다. 이후 변경은 아래 핸들러가 다시 불러옵니다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleConsent = (next: OntologyConsent) => {
    if (next === consent) return;
    if (
      next === 'Y' &&
      !window.confirm('모든 학생·교사의 개인정보 동의를 Y로 내보냅니다.\n실제로 동의를 확인한 뒤에만 선택하세요. 계속할까요?')
    ) {
      return;
    }
    setConsent(next);
    void loadPreview(year, next);
  };

  const handleYear = (next: number) => {
    setYear(next);
    void loadPreview(next, consent);
  };

  const handleGender = async (teacherId: string, gender: TeacherGender) => {
    setSavingId(teacherId);
    try {
      const res = await setTeacherGender(teacherId, gender);
      if (!res.success) {
        toast.error(res.error || '성별을 저장하지 못했습니다.');
        return;
      }
      await loadPreview(year, consent);
    } catch {
      toast.error('시스템 오류가 발생했습니다.');
    } finally {
      setSavingId(null);
    }
  };

  const handleDownload = async () => {
    setIsDownloading(true);
    try {
      const res = await downloadOntologyExport(year, consent);
      if (!res.success || !res.data) {
        toast.error(res.error || '내보내기 파일을 만들지 못했습니다.');
        return;
      }
      const zip = new JSZip();
      const folder = zip.folder('csv')!;
      // 엑셀에서 한글이 깨지지 않도록 BOM 바이트를 직접 붙여 넣습니다.
      res.data.files.forEach((f) => folder.file(f.name, utf8WithBom(f.content)));
      const blob = await zip.generateAsync({ type: 'blob' });
      const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      saveAs(blob, `ontology-input_${res.data.year}_${today}.zip`);
      toast.success('내보내기 파일을 내려받았습니다. 온톨로지 프로젝트에 옮긴 뒤 이 파일은 삭제해 주세요.');
    } catch {
      toast.error('시스템 오류가 발생했습니다.');
    } finally {
      setIsDownloading(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!isMaster) {
    return (
      <div className="flex flex-col items-center justify-center h-[60vh] text-center space-y-4">
        <div className="bg-amber-50 text-amber-600 p-6 rounded-full dark:bg-amber-950/40 dark:text-amber-300">
          <ShieldAlert className="h-12 w-12" />
        </div>
        <h1 className="text-2xl font-bold">접근 권한이 없습니다</h1>
        <p className="text-muted-foreground text-sm">온톨로지 내보내기는 마스터 관리자만 가능합니다.</p>
      </div>
    );
  }

  const missing = preview?.teachersMissingGender ?? 0;
  const canDownload = !!preview && missing === 0 && !isDownloading;
  const thisYear = new Date().getFullYear();
  const years = [thisYear - 1, thisYear, thisYear + 1];
  // 교사 성별 누락은 위 목록에서 직접 고르므로, 점검 목록에서는 중복으로 보여주지 않습니다.
  const otherIssues = (preview?.issues ?? []).filter((i) => i.code !== 'TEACHER_GENDER_MISSING' && i.code !== 'CONSENT_NOT_CONFIRMED');

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">온톨로지 내보내기</h1>
        <p className="text-sm text-muted-foreground">
          학생·교사 정보를 교회 온톨로지 프로젝트의 입력 템플릿(CSV)으로 내려받습니다. 파일에는 학생과 교사의 실명·연락처가 들어 있으니 옮긴 뒤 삭제해 주세요.
        </p>
      </div>

      {/* 1. 회기 / 개인정보동의 */}
      <section aria-label="내보내기 설정" className="rounded-2xl border bg-card p-5 shadow-sm space-y-5">
        <div className="space-y-2">
          <p className="text-sm font-semibold">회기(연도)</p>
          <div className="flex gap-2">
            {years.map((y) => (
              <button
                key={y}
                type="button"
                aria-pressed={year === y}
                onClick={() => handleYear(y)}
                className={`h-10 rounded-lg border px-4 text-sm font-medium transition-colors ${
                  year === y ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted'
                }`}
              >
                {y}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-sm font-semibold">개인정보동의</p>
          <div role="radiogroup" aria-label="개인정보동의" className="grid gap-2 sm:grid-cols-2">
            {CONSENT_OPTIONS.map((o) => (
              <button
                key={o.value}
                type="button"
                role="radio"
                aria-checked={consent === o.value}
                onClick={() => handleConsent(o.value)}
                className={`rounded-xl border p-3 text-left transition-colors ${
                  consent === o.value ? 'border-primary bg-primary/5' : 'hover:bg-muted'
                }`}
              >
                <span className="block text-sm font-semibold">{o.label}</span>
                <span className="block text-xs text-muted-foreground">{o.hint}</span>
              </button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            학생·교사 전원에게 같은 값이 들어갑니다. 아직 동의 여부를 확인하지 않았다면 N으로 두고, 나중에 온톨로지 쪽에서 고치세요.
          </p>
        </div>
      </section>

      {/* 2. 교사 성별 */}
      <section aria-label="교사 성별" className="rounded-2xl border bg-card shadow-sm">
        <div className="p-5 pb-3">
          <h2 className="text-base font-semibold">교사 성별</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            교사 계정에는 성별이 없어서 한 번 골라 저장해야 합니다. 저장해 두면 다음 내보내기부터는 다시 고르지 않아도 됩니다.
          </p>
          {preview && (
            <p className={`mt-2 text-sm font-medium ${missing > 0 ? 'text-destructive' : 'text-emerald-700 dark:text-emerald-400'}`}>
              {missing > 0
                ? `${preview.teachers.length}명 중 ${missing}명이 아직 선택되지 않았습니다.`
                : `교사 ${preview.teachers.length}명 모두 선택했습니다.`}
            </p>
          )}
        </div>
        <ul className="divide-y">
          {(preview?.teachers ?? []).map((t) => (
            <li key={t.id} className="flex items-center justify-between gap-3 px-5 py-3">
              <div className="min-w-0">
                <p className="truncate font-medium">{t.name}</p>
                <p className="text-xs text-muted-foreground">{t.department ?? '담당 부서 없음'}</p>
              </div>
              <div role="group" aria-label={`${t.name} 성별`} className="flex shrink-0 gap-1.5">
                {(['male', 'female'] as const).map((g) => (
                  <button
                    key={g}
                    type="button"
                    aria-pressed={t.gender === g}
                    disabled={savingId === t.id}
                    onClick={() => handleGender(t.id, g)}
                    className={`h-10 w-12 rounded-lg border text-sm font-medium transition-colors disabled:opacity-50 ${
                      t.gender === g ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted'
                    }`}
                  >
                    {GENDER_LABEL[g]}
                  </button>
                ))}
              </div>
            </li>
          ))}
          {preview && preview.teachers.length === 0 && (
            <li className="px-5 py-6 text-center text-sm text-muted-foreground">승인된 교사 계정이 없습니다.</li>
          )}
        </ul>
      </section>

      {/* 3. 미리보기 */}
      <section aria-label="내보낼 내용" className="rounded-2xl border bg-card p-5 shadow-sm space-y-4">
        <h2 className="text-base font-semibold">내보낼 내용</h2>
        {preview ? (
          <>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                ['학생', preview.counts.students],
                ['교사', preview.counts.teachers],
                ['조직(부서)', preview.counts.orgs],
                ['반', preview.counts.classes],
              ].map(([label, value]) => (
                <div key={label as string} className="rounded-xl bg-muted/50 p-3">
                  <dt className="text-xs text-muted-foreground">{label}</dt>
                  <dd className="text-xl font-bold tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
            <p className="text-xs text-muted-foreground">
              비활성 학생 {preview.counts.excludedInactive}명은 제외합니다. 속회·예산 파일은 제목 줄만 들어 있습니다.
            </p>

            {otherIssues.length > 0 ? (
              <div className="space-y-2">
                <p className="flex items-center gap-1.5 text-sm font-semibold">
                  <AlertTriangle className="h-4 w-4 text-amber-600" />
                  확인이 필요한 항목
                </p>
                <ul className="space-y-2">
                  {otherIssues.map((i) => (
                    <li key={i.code} className="rounded-xl border bg-amber-50/60 p-3 text-sm dark:bg-amber-500/10">
                      <p className="font-medium">
                        {ISSUE_TITLE[i.code] ?? i.code} · {i.count}건
                      </p>
                      <p className="text-xs text-muted-foreground">{i.message}</p>
                      <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                        {i.refs.join(', ')}
                        {i.count > i.refs.length ? ' …' : ''}
                      </p>
                    </li>
                  ))}
                </ul>
                <p className="text-xs text-muted-foreground">
                  번호(S0001, T001)는 내려받은 파일의 성도ID입니다. 파일을 엑셀로 열어 해당 행을 고친 뒤 온톨로지에 적재하세요.
                </p>
              </div>
            ) : (
              <p className="flex items-center gap-1.5 text-sm text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-4 w-4" />
                확인이 필요한 항목이 없습니다.
              </p>
            )}
          </>
        ) : (
          <p className="text-sm text-muted-foreground">내보낼 내용을 불러오지 못했습니다. 잠시 뒤 다시 시도해 주세요.</p>
        )}

        <div className="space-y-2 border-t pt-4">
          <Button onClick={handleDownload} disabled={!canDownload} className="w-full sm:w-auto">
            {isDownloading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
            CSV 묶음(ZIP) 내려받기
          </Button>
          {missing > 0 && <p className="text-xs text-destructive">교사 {missing}명의 성별을 먼저 선택해 주세요.</p>}
          <p className="flex gap-1.5 text-xs text-muted-foreground">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              ZIP을 풀면 <code>csv</code> 폴더가 나옵니다. 온톨로지 프로젝트에서{' '}
              <code>python -m tools.importer load --input (csv 폴더) --db data/church_ontology_real.db</code>로 적재합니다.
            </span>
          </p>
        </div>
      </section>
    </div>
  );
}
