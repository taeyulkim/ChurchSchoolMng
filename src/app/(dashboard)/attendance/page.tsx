'use client';

import { useState, useEffect } from 'react';
import { format } from 'date-fns';
import { ko } from 'date-fns/locale';
import { CalendarIcon, Save, Loader2, CheckCircle2, QrCode, Coins } from 'lucide-react';

import { cn } from '@/lib/utils';
import { ACTIVE_DEPARTMENTS } from '@/lib/departments';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { toast } from 'sonner';

import { getStudents } from '@/lib/actions/student';
import { getAttendanceByDate, upsertAttendance, grantAttendanceTalents } from '@/lib/actions/attendance';
import { AttendanceQrScanDialog } from '@/components/attendance/attendance-qr-scan-dialog';
import { Database } from '@/lib/supabase/database.types';

type StudentRow = Database['public']['Tables']['students']['Row'];

const UNSAVED_MESSAGE = '저장하지 않은 출석 체크가 있습니다. 이동하면 체크한 내용이 사라집니다. 계속할까요?';

export default function AttendancePage() {
  const [date, setDate] = useState<Date>(new Date());
  const [department, setDepartment] = useState('어린이부');
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [attendance, setAttendance] = useState<Record<number, boolean>>({});
  /** 서버에 저장된 출석 상태. 화면의 체크와 비교해 "저장 안 된 변경"을 계산합니다. */
  const [saved, setSaved] = useState<Record<number, boolean>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isQrOpen, setIsQrOpen] = useState(false);
  const [isGrantingTalent, setIsGrantingTalent] = useState(false);

  const loadData = async (selectedDate: Date) => {
    setIsLoading(true);
    const dateStr = format(selectedDate, 'yyyy-MM-dd');
    const [studentsRes, attendanceRes] = await Promise.all([
      getStudents(),
      getAttendanceByDate(dateStr)
    ]);

    if (studentsRes.success && studentsRes.data) {
      setStudents(studentsRes.data);
    }
    
    if (attendanceRes.success && attendanceRes.data) {
      const attMap: Record<number, boolean> = {};
      attendanceRes.data.forEach((record: any) => {
        attMap[record.student_id] = record.is_present;
      });
      setAttendance(attMap);
      setSaved(attMap);
    }
    
    setIsLoading(false);
  };

  useEffect(() => {
    loadData(date);
  }, [date]);

  const filteredList = students.filter(s => s.department === department);
  const presentCount = filteredList.filter(s => attendance[s.id]).length;
  const unsavedCount = students.filter(s => !!attendance[s.id] !== !!saved[s.id]).length;
  const isDirty = unsavedCount > 0;

  // 저장하지 않은 체크가 있으면 새로고침/창 닫기 전에 브라우저 경고를 띄웁니다.
  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isDirty]);

  // 다른 메뉴(하단 탭·사이드바 등 링크)로 이동할 때도 확인합니다.
  useEffect(() => {
    if (!isDirty) return;
    const onClickCapture = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const anchor = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!anchor || anchor.target === '_blank') return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return;
      if (!window.confirm(UNSAVED_MESSAGE)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    document.addEventListener('click', onClickCapture, true);
    return () => document.removeEventListener('click', onClickCapture, true);
  }, [isDirty]);

  const confirmDiscard = () => !isDirty || window.confirm(UNSAVED_MESSAGE);

  const handleToggle = (studentId: number) => {
    setAttendance(prev => ({
      ...prev,
      [studentId]: !prev[studentId]
    }));
  };

  /** 지금 부서의 출석을 저장합니다. 성공하면 true. quiet이면 성공 안내를 띄우지 않습니다. */
  const saveCurrentDepartment = async ({ quiet = false } = {}): Promise<boolean> => {
    setIsSaving(true);
    try {
      const records = filteredList.map(student => ({
        student_id: student.id,
        attendance_date: format(date, 'yyyy-MM-dd'),
        is_present: attendance[student.id] || false
      }));

      const res = await upsertAttendance(records);

      if (!res.success) {
        toast.error('출석 저장 중 오류가 발생했습니다.');
        return false;
      }

      setSaved(prev => {
        const next = { ...prev };
        records.forEach(r => { next[r.student_id] = r.is_present; });
        return next;
      });
      if (!quiet) {
        toast.success(`${format(date, 'M월 d일')} ${department} 출석이 저장되었습니다. (출석: ${presentCount}명 / ${filteredList.length}명)`);
      }
      return true;
    } catch (error) {
      console.error(error);
      toast.error('출석 저장 중 오류가 발생했습니다.');
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  const handleSave = () => {
    void saveCurrentDepartment();
  };

  const handleGrantTalent = async () => {
    // 달란트는 서버에 저장된 출석 기준으로 부여되므로, 저장 안 된 체크가 있으면 먼저 저장합니다.
    const savedFirst = isDirty;
    if (isDirty) {
      const ok = window.confirm(
        `저장하지 않은 출석 체크가 ${unsavedCount}건 있습니다.\n출석을 먼저 저장한 뒤 달란트를 부여할까요?`
      );
      if (!ok) return;
    }

    if (presentCount === 0) {
      toast.info(`${department}에 출석으로 체크된 학생이 없습니다.`);
      return;
    }

    setIsGrantingTalent(true);
    try {
      if (savedFirst && !(await saveCurrentDepartment({ quiet: true }))) return;

      const studentIds = filteredList.map(s => s.id);
      const res = await grantAttendanceTalents(studentIds, format(date, 'yyyy-MM-dd'));

      if (!res.success) {
        toast.error('달란트 부여 중 오류가 발생했습니다.');
        return;
      }

      const count = res.data?.count ?? 0;
      if (count === 0) {
        toast.info(`${savedFirst ? '출석을 저장했습니다. ' : ''}출석한 학생은 모두 이미 오늘 출석 달란트를 받았습니다.`);
      } else {
        toast.success(`${savedFirst ? '출석을 저장하고 ' : ''}${count}명에게 ${res.data?.amount ?? 2}달란트씩 부여했습니다.`);
      }
    } finally {
      setIsGrantingTalent(false);
    }
  };

  const handleSelectAll = (checked: boolean) => {
    const newState: Record<number, boolean> = { ...attendance };
    filteredList.forEach(student => {
      newState[student.id] = checked;
    });
    setAttendance(newState);
  };

  const allChecked = filteredList.length > 0 && filteredList.every(s => attendance[s.id]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">출석 체크</h1>
          <p className="text-sm text-muted-foreground">날짜와 부서를 선택하여 출석을 기록합니다.</p>
        </div>

        <div className="flex flex-wrap gap-2 w-full sm:w-auto">
          <Button variant="outline" onClick={() => {
            const dataToExport = filteredList.map(s => ({
              이름: s.name,
              성별: s.gender === 'male' ? '남' : '여',
              학교: s.school || '',
              학년: s.grade || '',
              출석여부: attendance[s.id] ? '출석' : '결석'
            }));
            import('@/lib/export').then(m => m.downloadExcel(dataToExport, `${format(date, 'yyyy-MM-dd')}_${department}_출석부`));
          }} className="flex-auto sm:flex-none">
            엑셀 다운로드
          </Button>
          <Button variant="outline" onClick={() => setIsQrOpen(true)} className="flex-auto sm:flex-none">
            <QrCode className="mr-2 h-4 w-4" />
            QR 출석 체크
          </Button>
          <Button variant="outline" onClick={handleGrantTalent} disabled={isGrantingTalent || isSaving || isLoading} className="flex-auto sm:flex-none">
            {isGrantingTalent ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Coins className="mr-2 h-4 w-4" />}
            달란트 일괄 부여
          </Button>
        </div>
      </div>

      {/* 컨트롤 패널 */}
      <div className="flex flex-col sm:flex-row gap-4 p-4 bg-card border rounded-xl shadow-sm">
        <div className="space-y-1.5 flex-1">
          <label className="text-xs font-medium text-muted-foreground">출석일</label>
          <Popover>
            <PopoverTrigger render={
              <Button
                variant="outline"
                className={cn(
                  'w-full justify-start text-left font-normal',
                  !date && 'text-muted-foreground'
                )}
              >
                <CalendarIcon className="mr-2 h-4 w-4" />
                {date ? format(date, 'PPP', { locale: ko }) : <span>날짜 선택</span>}
              </Button>
            } />
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar
                mode="single"
                selected={date}
                onSelect={(d) => d && confirmDiscard() && setDate(d)}
                locale={ko}
              />
            </PopoverContent>
          </Popover>
        </div>
        
        <div className="space-y-1.5 flex-1">
          <label className="text-xs font-medium text-muted-foreground">부서</label>
          <Select
            value={department}
            onValueChange={(val) => {
              if (!val || val === department || !confirmDiscard()) return;
              setAttendance(saved);
              setDepartment(val);
            }}
          >
            <SelectTrigger>
              <SelectValue placeholder="부서 선택" />
            </SelectTrigger>
            <SelectContent>
              {ACTIVE_DEPARTMENTS.map((dept) => (
                <SelectItem key={dept} value={dept}>{dept}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* 출석 리스트 */}
      <div className="bg-card border rounded-xl shadow-sm overflow-hidden">
        {/* 리스트 헤더 (전체 선택) */}
        <div className="flex items-center justify-between p-4 bg-muted/30 border-b">
          <div className="flex items-center gap-3">
            <Checkbox
              id="selectAll"
              checked={allChecked}
              onCheckedChange={(checked) => handleSelectAll(checked as boolean)}
              className="data-[state=checked]:bg-primary data-[state=checked]:border-primary"
            />
            <label htmlFor="selectAll" className="text-sm font-medium cursor-pointer select-none">
              전체 선택
            </label>
          </div>
          <div className="text-sm text-muted-foreground">
            출석 <span className="font-semibold text-foreground">{presentCount}</span> / 총 <span className="font-semibold text-foreground">{filteredList.length}</span>명
          </div>
        </div>

        {/* 리스트 아이템 */}
        <div className="divide-y relative">
          {isLoading && (
            <div className="absolute inset-0 bg-background/50 flex items-center justify-center z-10">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
            </div>
          )}
          {filteredList.map((student) => {
            const isPresent = attendance[student.id] || false;
            
            return (
              <div 
                key={student.id} 
                className={cn(
                  "p-4 flex items-center justify-between transition-colors cursor-pointer sm:hover:bg-muted/30 active:bg-muted/50",
                  isPresent ? "bg-primary/5 sm:hover:bg-primary/10" : ""
                )}
                onClick={() => handleToggle(student.id)}
              >
                <div className="flex items-center gap-4">
                  <Checkbox 
                    checked={isPresent} 
                    onCheckedChange={() => handleToggle(student.id)}
                    className="data-[state=checked]:bg-primary data-[state=checked]:border-primary pointer-events-none"
                  />
                  <div>
                    <div className="font-semibold">{student.name}</div>
                    <div className="text-xs text-muted-foreground mt-0.5">
                      {student.school} {student.grade}
                    </div>
                  </div>
                </div>
                
                <div>
                  {isPresent ? (
                    <div className="flex items-center gap-1.5 text-sm font-medium text-emerald-600 bg-emerald-50 px-2 py-1 rounded-md dark:text-emerald-300 dark:bg-emerald-950/40">
                      <CheckCircle2 className="h-4 w-4" />
                      출석
                    </div>
                  ) : (
                    <div className="text-sm font-medium text-muted-foreground px-2 py-1">
                      결석
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 고정 저장 바에 목록 끝이 가려지지 않도록 하는 여백 */}
      <div aria-hidden className="h-20" />

      {/* 하단 고정 저장 바: 모바일은 하단 탭 바로 위, PC는 오른쪽 아래 */}
      <div
        role="region"
        aria-label="출석 저장"
        className="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom,0px))] z-40 border-t bg-background/95 px-4 py-3 shadow-[0_-4px_16px_rgba(0,0,0,0.06)] backdrop-blur lg:inset-x-auto lg:bottom-6 lg:right-8 lg:rounded-2xl lg:border lg:px-5"
      >
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 lg:gap-6">
          <div className="min-w-0 text-sm">
            <p className="font-semibold tabular-nums">
              {department} 출석 {presentCount} / {filteredList.length}명
            </p>
            {isDirty ? (
              <p className="text-xs font-medium text-amber-600 dark:text-amber-400">저장 안 된 변경 {unsavedCount}건</p>
            ) : (
              <p className="text-xs text-muted-foreground">저장된 상태입니다</p>
            )}
          </div>
          <Button onClick={handleSave} disabled={isSaving || isLoading} className="h-11 shrink-0 px-5 shadow-sm">
            {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
            출석 저장
          </Button>
        </div>
      </div>

      {/* QR 출석 체크 다이얼로그 */}
      <Dialog open={isQrOpen} onOpenChange={setIsQrOpen}>
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>QR 출석 체크</DialogTitle>
            <DialogDescription>
              {format(date, 'M월 d일', { locale: ko })} 기준으로 학생 QR 코드(학생증)를 스캔하면 바로 출석 처리됩니다.
            </DialogDescription>
          </DialogHeader>
          {isQrOpen && (
            <AttendanceQrScanDialog
              attendanceDate={format(date, 'yyyy-MM-dd')}
              onChecked={(studentId) => {
                setAttendance(prev => ({ ...prev, [studentId]: true }));
                setSaved(prev => ({ ...prev, [studentId]: true }));
              }}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
