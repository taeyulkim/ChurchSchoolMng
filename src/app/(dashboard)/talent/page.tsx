'use client';

import { useState, useEffect } from 'react';
import { Coins, Search, Loader2, Plus, Minus, BookOpen, Download, RotateCcw, Filter, QrCode, Users, MoreHorizontal } from 'lucide-react';
import { format } from 'date-fns';
import { ko } from 'date-fns/locale';

import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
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
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';

import { getStudents } from '@/lib/actions/student';
import { getAttendanceByDate } from '@/lib/actions/attendance';
import { getKstDateString, getKstDayStartIso } from '@/lib/date-kst';
import { ACTIVE_DEPARTMENTS } from '@/lib/departments';
import { getTalentHistory, getTalentRules, resetAllTalents } from '@/lib/actions/talent';
import { isMasterAdmin } from '@/lib/actions/user';
import { Database } from '@/lib/supabase/database.types';
import { TalentQrScanDialog } from '@/components/talent/talent-qr-scan-dialog';
import { TalentPassbookDialog } from '@/components/talent/talent-passbook-dialog';
import { TalentBulkGrantDialog } from '@/components/talent/talent-bulk-grant-dialog';
import { DEFAULT_TALENT_RULES, categoryLabel, type TalentRule } from '@/lib/talent-categories';
import { normalizeCategory } from '@/lib/talent-passbook';

type StudentRow = Database['public']['Tables']['students']['Row'];

const DEPARTMENTS = ['전체', ...ACTIVE_DEPARTMENTS];

const QUARTERS = [
  { value: 'all', label: '전체' },
  { value: 'q1', label: '1분기 (1~3월)' },
  { value: 'q2', label: '2분기 (4~6월)' },
  { value: 'q3', label: '3분기 (7~9월)' },
  { value: 'q4', label: '4분기 (10~12월)' },
] as const;

type Quarter = typeof QUARTERS[number]['value'];

function getQuarterRange(year: number, quarter: Quarter): { startDate: string; endDate: string } {
  const ranges: Record<Quarter, [string, string]> = {
    all: [`${year}-01-01`, `${year}-12-31`],
    q1: [`${year}-01-01`, `${year}-03-31`],
    q2: [`${year}-04-01`, `${year}-06-30`],
    q3: [`${year}-07-01`, `${year}-09-30`],
    q4: [`${year}-10-01`, `${year}-12-31`],
  };
  const [start, end] = ranges[quarter];
  return { startDate: `${start}T00:00:00`, endDate: `${end}T23:59:59.999` };
}

export default function TalentPage() {
  const [searchQuery, setSearchQuery] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('전체');
  const [talentsData, setTalentsData] = useState<StudentRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [passbook, setPassbook] = useState<{ student: StudentRow; mode: 'grant' | 'use'; focusPassbook: boolean } | null>(null);
  /** 학생별 오늘(한국 날짜) 받은 달란트 (부여 − 정정, 사용은 제외) */
  const [todayGain, setTodayGain] = useState<Record<number, number>>({});
  const [rules, setRules] = useState<TalentRule[]>(DEFAULT_TALENT_RULES);
  const [isExporting, setIsExporting] = useState(false);

  const [isExportDialogOpen, setIsExportDialogOpen] = useState(false);
  const [exportYear, setExportYear] = useState(new Date().getFullYear());
  const [exportQuarter, setExportQuarter] = useState<Quarter>('all');

  const [isMaster, setIsMaster] = useState(false);
  const [isResetDialogOpen, setIsResetDialogOpen] = useState(false);
  const [isResetting, setIsResetting] = useState(false);

  const [isQrScanOpen, setIsQrScanOpen] = useState(false);
  const [qrFoundStudent, setQrFoundStudent] = useState<StudentRow | null>(null);

  const [onlyPresentToday, setOnlyPresentToday] = useState(false);
  const [presentIds, setPresentIds] = useState<Set<number>>(new Set());
  const [isBulkOpen, setIsBulkOpen] = useState(false);
  const [highlightId, setHighlightId] = useState<number | null>(null);

  // 첫 로딩에만 스피너를 보여줍니다. 부여/사용 후 갱신할 때 목록을 스피너로 바꾸면
  // 페이지 높이가 줄어 스크롤이 맨 위로 튀므로, 목록을 그대로 둔 채 값만 갱신합니다.
  const loadData = async () => {
    const [res, masterCheck, rulesRes, attendanceRes, todayRes] = await Promise.all([
      getStudents(),
      isMasterAdmin(),
      getTalentRules(),
      getAttendanceByDate(getKstDateString()),
      getTalentHistory({ startDate: getKstDayStartIso() }),
    ]);
    setIsMaster(masterCheck);
    if (todayRes?.success && todayRes.data) {
      const gain: Record<number, number> = {};
      todayRes.data.forEach((e) => {
        if (e.student_id == null || normalizeCategory(e) === 'use') return;
        if (e.type === 'grant') gain[e.student_id] = (gain[e.student_id] ?? 0) + e.amount;
        else if (e.corrects_id != null) gain[e.student_id] = (gain[e.student_id] ?? 0) - e.amount;
      });
      setTodayGain(gain);
    }
    if (rulesRes.success && rulesRes.data) setRules(rulesRes.data);
    if (attendanceRes.success && attendanceRes.data) {
      setPresentIds(
        new Set(
          attendanceRes.data
            .filter((a) => a.is_present && a.student_id != null)
            .map((a) => a.student_id as number)
        )
      );
    }
    if (res.success && res.data) {
      setTalentsData(res.data);
    } else {
      toast.error('학생 데이터를 불러오지 못했습니다.');
    }
    setIsLoading(false);
  };

  useEffect(() => {
    loadData();
  }, []);

  const filteredTalents = talentsData.filter(student => {
    const matchesSearch = student.name.includes(searchQuery);
    const matchesDepartment = departmentFilter === '전체' || student.department === departmentFilter;
    const matchesPresent = !onlyPresentToday || presentIds.has(student.id);
    return matchesSearch && matchesDepartment && matchesPresent;
  });

  useEffect(() => {
    if (highlightId === null) return;
    const timer = window.setTimeout(() => setHighlightId(null), 2500);
    return () => window.clearTimeout(timer);
  }, [highlightId]);

  // 방금 작업한 학생 카드를 표시하고, 화면 밖이면 그 위치로 스크롤합니다.
  const focusStudent = (id: number) => {
    setHighlightId(id);
    window.setTimeout(() => {
      const el = document.getElementById(`talent-card-${id}`);
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const fullyVisible = rect.top >= 72 && rect.bottom <= window.innerHeight - 88;
      if (!fullyVisible) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 200);
  };

  const openPassbook = (student: StudentRow, mode: 'grant' | 'use', focusPassbook = false) => {
    setPassbook({ student, mode, focusPassbook });
  };

  const handleQrFound = (student: StudentRow) => {
    setIsQrScanOpen(false);
    setQrFoundStudent(student);
  };

  const handleExportHistory = async () => {
    setIsExporting(true);
    try {
      const { startDate, endDate } = getQuarterRange(exportYear, exportQuarter);
      const res = await getTalentHistory({ startDate, endDate });
      if (!res.success || !res.data) {
        toast.error('이력을 불러오지 못했습니다.');
        return;
      }
      if (res.data.length === 0) {
        toast.error('선택한 기간에 이력이 없습니다.');
        return;
      }
      const rows = res.data.map((entry) => ({
        일시: format(new Date(entry.created_at), 'yyyy-MM-dd HH:mm', { locale: ko }),
        학생: entry.student_name,
        구분: entry.type === 'grant' ? '부여' : '차감',
        항목: categoryLabel(normalizeCategory(entry)),
        수량: entry.amount,
        사유: entry.reason,
        기록자: entry.recorded_by_name,
      }));
      const quarterLabel = QUARTERS.find(q => q.value === exportQuarter)?.label ?? '';
      const { downloadExcel } = await import('@/lib/export');
      downloadExcel(rows, `달란트_변경이력_${exportYear}_${quarterLabel.replace(/\s/g, '')}`);
      setIsExportDialogOpen(false);
    } finally {
      setIsExporting(false);
    }
  };

  const handleResetAll = async () => {
    setIsResetting(true);
    try {
      const res = await resetAllTalents();
      if (!res.success) {
        toast.error(res.error || '초기화 중 오류가 발생했습니다.');
        return;
      }
      toast.success(`${res.data?.count ?? 0}명의 달란트가 초기화되었습니다.`);
      setIsResetDialogOpen(false);
      loadData();
    } finally {
      setIsResetting(false);
    }
  };

  const handleExcelExport = () => {
    const dataToExport = filteredTalents.map(s => ({
      부서: s.department,
      이름: s.name,
      학교: s.school || '',
      학년: s.grade || '',
      누적달란트: s.total_talents || 0
    }));
    import('@/lib/export').then(m => m.downloadExcel(dataToExport, `달란트현황`));
  };

  return (
    <div className="space-y-6">
      {/* 헤더 */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">달란트 관리</h1>
          <p className="text-sm text-muted-foreground">학생들의 달란트 통장을 확인하고 부여/사용합니다.</p>
        </div>
        {/* 휴대폰: 주 버튼(일괄 부여) + 더보기 메뉴 / PC: 모든 버튼 */}
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <Button className="h-10 flex-1 sm:h-8 sm:flex-none shadow-sm" onClick={() => setIsBulkOpen(true)}>
            <Users className="mr-2 h-4 w-4" />
            달란트 일괄 부여
          </Button>
          {isMaster && (
            <Button
              variant="outline"
              className="hidden sm:inline-flex shadow-sm text-destructive border-destructive/30 hover:bg-destructive/10"
              onClick={() => setIsResetDialogOpen(true)}
            >
              <RotateCcw className="mr-2 h-4 w-4" />
              전 인원 달란트 초기화
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label="더보기"
              className="sm:hidden inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg border bg-background px-3 text-sm font-medium shadow-sm transition-colors hover:bg-muted dark:border-input dark:bg-input/30"
            >
              <MoreHorizontal className="h-4 w-4" />
              더보기
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={handleExcelExport}>엑셀 다운로드</DropdownMenuItem>
              <DropdownMenuItem onClick={() => setIsExportDialogOpen(true)}>
                <Download className="mr-2 h-4 w-4" />
                변경 이력 엑셀 다운로드
              </DropdownMenuItem>
              {isMaster && (
                <DropdownMenuItem className="text-destructive" onClick={() => setIsResetDialogOpen(true)}>
                  <RotateCcw className="mr-2 h-4 w-4" />
                  전 인원 달란트 초기화
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* 검색·필터 (휴대폰은 두 줄: 검색+부서 / 오늘 출석자+QR) 및 엑셀 다운로드(PC) */}
      <div className="flex flex-col sm:flex-row gap-4 justify-between items-center w-full">
        <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto sm:flex-1">
          <div className="flex gap-2 w-full sm:w-auto sm:flex-1">
            <div className="relative min-w-0 flex-1 sm:max-w-md">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="이름으로 학생 검색..."
                className="pl-9 h-11 bg-card rounded-xl shadow-sm border-transparent focus-visible:bg-background"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
            <Select value={departmentFilter} onValueChange={(val) => val && setDepartmentFilter(val)}>
              <SelectTrigger className="w-[120px] shrink-0 sm:w-[140px] h-11 bg-card shadow-sm">
                <Filter className="mr-2 h-4 w-4 text-muted-foreground" />
                <SelectValue placeholder="부서 선택" />
              </SelectTrigger>
              <SelectContent>
                {DEPARTMENTS.map((dept) => (
                  <SelectItem key={dept} value={dept}>{dept === '전체' ? '전체 부서' : dept}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex gap-2 w-full sm:w-auto">
            <div className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-xl border bg-card px-3 shadow-sm sm:flex-none">
              <Checkbox
                id="only-present-today"
                checked={onlyPresentToday}
                onCheckedChange={(checked) => setOnlyPresentToday(checked === true)}
              />
              <label htmlFor="only-present-today" className="cursor-pointer select-none whitespace-nowrap text-sm">
                오늘 출석자만 <span className="text-xs text-muted-foreground tabular-nums">({presentIds.size}명)</span>
              </label>
            </div>
            <Button variant="outline" className="flex-1 sm:flex-none h-11 shadow-sm" onClick={() => setIsQrScanOpen(true)}>
              <QrCode className="mr-2 h-4 w-4" />
              QR로 찾기
            </Button>
          </div>
        </div>

        <div className="hidden sm:flex gap-2">
          <Button variant="outline" className="shadow-sm" onClick={handleExcelExport}>
            엑셀 다운로드
          </Button>
          <Button variant="outline" className="shadow-sm" onClick={() => setIsExportDialogOpen(true)}>
            <Download className="mr-2 h-4 w-4" />
            변경 이력 엑셀 다운로드
          </Button>
        </div>
      </div>

      {/* 달란트 현황 리스트 (카드 기반 반응형) */}
      {isLoading ? (
        <div className="flex items-center justify-center py-10">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredTalents.length === 0 && (
            <p className="col-span-full py-10 text-center text-sm text-muted-foreground">
              {onlyPresentToday && presentIds.size === 0
                ? '오늘 출석 기록이 없습니다. 출석 체크에서 출석을 먼저 저장해주세요.'
                : '조건에 맞는 학생이 없습니다.'}
            </p>
          )}
          {filteredTalents.map((student) => (
            <div
              key={student.id}
              id={`talent-card-${student.id}`}
              className={cn(
                'bg-card rounded-2xl border p-5 shadow-sm flex flex-col gap-4 group hover:border-primary/30 transition-all scroll-mt-20',
                highlightId === student.id && 'border-primary ring-2 ring-primary/40'
              )}
            >
              <div className="flex justify-between items-start">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary font-bold text-sm">
                    {student.name.charAt(0)}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-lg">{student.name}</span>
                      <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4 bg-muted text-muted-foreground border-0">
                        {student.department}
                      </Badge>
                    </div>
                  </div>
                </div>
              
              <div className="text-right">
                <div className="text-2xl font-bold tracking-tight text-primary flex items-center gap-1 justify-end">
                  <Coins className="h-5 w-5" />
                  {(student.total_talents || 0).toLocaleString()}
                </div>
                <div className="text-xs font-medium text-muted-foreground">
                  누적 달란트
                  {(todayGain[student.id] ?? 0) !== 0 && (
                    <span
                      className={cn(
                        'ml-1.5 font-semibold tabular-nums',
                        todayGain[student.id] > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                      )}
                    >
                      · 오늘 {todayGain[student.id] > 0 ? '+' : '−'}{Math.abs(todayGain[student.id])}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex gap-2 pt-2 border-t border-muted/50 mt-1">
              <Button 
                variant="outline" 
                className="flex-1 h-9 bg-emerald-50/50 hover:bg-emerald-100/50 hover:text-emerald-700 text-emerald-600 border-emerald-200 dark:bg-emerald-950/40 dark:hover:bg-emerald-950/60 dark:hover:text-emerald-200 dark:text-emerald-300 dark:border-emerald-900"
                onClick={() => openPassbook(student, 'grant')}
              >
                <Plus className="mr-1.5 h-3.5 w-3.5" />
                부여
              </Button>
              <Button 
                variant="outline" 
                className="flex-1 h-9 bg-rose-50/50 hover:bg-rose-100/50 hover:text-rose-700 text-rose-600 border-rose-200 dark:bg-rose-950/40 dark:hover:bg-rose-950/60 dark:hover:text-rose-200 dark:text-rose-300 dark:border-rose-900"
                onClick={() => openPassbook(student, 'use')}
              >
                <Minus className="mr-1.5 h-3.5 w-3.5" />
                사용
              </Button>
              <Button
                variant="outline"
                aria-label={`${student.name} 달란트 통장 보기`}
                className="h-9 px-3"
                onClick={() => openPassbook(student, 'grant', true)}
              >
                <BookOpen className="mr-1.5 h-3.5 w-3.5" />
                통장
              </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 달란트 통장 (부여 / 사용 / 이력) */}
      <TalentPassbookDialog
        student={passbook?.student ?? null}
        initialMode={passbook?.mode ?? 'grant'}
        focusPassbook={passbook?.focusPassbook ?? false}
        rules={rules}
        onClose={() => {
          const id = passbook?.student.id;
          setPassbook(null);
          if (id != null) focusStudent(id);
        }}
        onChanged={loadData}
      />

      {/* 달란트 일괄 부여 (항목 + 학생 여러 명, 출석 제외) */}
      <TalentBulkGrantDialog
        open={isBulkOpen}
        onOpenChange={setIsBulkOpen}
        students={talentsData}
        rules={rules}
        presentIds={presentIds}
        initialDepartment={departmentFilter}
        initialOnlyPresent={onlyPresentToday}
        onDone={loadData}
      />

      {/* 변경 이력 다운로드 기간 선택 다이얼로그 */}
      <Dialog open={isExportDialogOpen} onOpenChange={setIsExportDialogOpen}>
        <DialogContent className="sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle>변경 이력 엑셀 다운로드</DialogTitle>
            <DialogDescription>다운로드할 기간을 선택해주세요.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label>연도</Label>
              <Select value={String(exportYear)} onValueChange={(val) => setExportYear(Number(val))}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Array.from({ length: 5 }, (_, i) => new Date().getFullYear() - i).map((year) => (
                    <SelectItem key={year} value={String(year)}>{year}년</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>기간</Label>
              <Select value={exportQuarter} onValueChange={(val) => val && setExportQuarter(val as Quarter)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {QUARTERS.map((q) => (
                    <SelectItem key={q.value} value={q.value}>{q.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="flex items-center justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setIsExportDialogOpen(false)} disabled={isExporting}>
              취소
            </Button>
            <Button onClick={handleExportHistory} disabled={isExporting}>
              {isExporting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
              다운로드
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* 전 인원 달란트 초기화 확인 다이얼로그 */}
      <Dialog open={isResetDialogOpen} onOpenChange={setIsResetDialogOpen}>
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>전 인원 달란트 초기화</DialogTitle>
            <DialogDescription>
              모든 학생의 달란트를 0으로 초기화하시겠습니까? 초기화 내역은 변경 이력에 남지만, 되돌리려면 다시 일일이 부여해야 합니다.
            </DialogDescription>
          </DialogHeader>
          <div className="flex items-center justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setIsResetDialogOpen(false)} disabled={isResetting}>
              취소
            </Button>
            <Button variant="destructive" onClick={handleResetAll} disabled={isResetting}>
              {isResetting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
              초기화
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* QR 스캔 다이얼로그 */}
      <Dialog open={isQrScanOpen} onOpenChange={setIsQrScanOpen}>
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>QR로 학생 찾기</DialogTitle>
            <DialogDescription>학생의 QR 코드를 카메라에 비춰주세요.</DialogDescription>
          </DialogHeader>
          {isQrScanOpen && <TalentQrScanDialog onFound={handleQrFound} />}
        </DialogContent>
      </Dialog>

      {/* QR로 찾은 학생 확인 다이얼로그 */}
      <Dialog open={!!qrFoundStudent} onOpenChange={(open) => !open && setQrFoundStudent(null)}>
        <DialogContent className="sm:max-w-[380px]">
          <DialogHeader>
            <DialogTitle>학생을 찾았습니다</DialogTitle>
            <DialogDescription>부여 또는 사용을 선택해주세요.</DialogDescription>
          </DialogHeader>
          {qrFoundStudent && (
            <div className="space-y-4 py-2">
              <div className="flex items-center gap-3 p-3 rounded-xl bg-muted/40 border">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary font-bold text-sm shrink-0">
                  {qrFoundStudent.name.charAt(0)}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">{qrFoundStudent.name}</span>
                    <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4 bg-muted text-muted-foreground border-0">
                      {qrFoundStudent.department}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    누적 달란트 {(qrFoundStudent.total_talents || 0).toLocaleString()}
                  </p>
                </div>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  className="flex-1 bg-emerald-50/50 hover:bg-emerald-100/50 hover:text-emerald-700 text-emerald-600 border-emerald-200 dark:bg-emerald-950/40 dark:hover:bg-emerald-950/60 dark:hover:text-emerald-200 dark:text-emerald-300 dark:border-emerald-900"
                  onClick={() => { openPassbook(qrFoundStudent, 'grant'); setQrFoundStudent(null); }}
                >
                  <Plus className="mr-1.5 h-3.5 w-3.5" />
                  부여
                </Button>
                <Button
                  variant="outline"
                  className="flex-1 bg-rose-50/50 hover:bg-rose-100/50 hover:text-rose-700 text-rose-600 border-rose-200 dark:bg-rose-950/40 dark:hover:bg-rose-950/60 dark:hover:text-rose-200 dark:text-rose-300 dark:border-rose-900"
                  onClick={() => { openPassbook(qrFoundStudent, 'use'); setQrFoundStudent(null); }}
                >
                  <Minus className="mr-1.5 h-3.5 w-3.5" />
                  사용
                </Button>
              </div>
            </div>
          )}
          <div className="flex justify-end pt-2">
            <Button variant="outline" onClick={() => setQrFoundStudent(null)}>취소</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
