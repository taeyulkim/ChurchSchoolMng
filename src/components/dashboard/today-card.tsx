import Link from 'next/link';
import { CalendarDays, ClipboardCheck, Cake, ArrowRight } from 'lucide-react';

export interface TodayAttendance {
  /** 예: '어린이부' 또는 '전체' */
  label: string;
  present: number;
  total: number;
}

export interface TodayUpcomingItem {
  id: string;
  title: string;
  /** 예: '12/3 (수)' */
  dateLabel: string;
  isToday: boolean;
}

interface TodayCardProps {
  /** 예: '11월 30일 (일)' */
  dateLabel: string;
  attendance: TodayAttendance;
  birthdays: string[];
  upcoming: TodayUpcomingItem[];
}

/**
 * 대시보드 맨 위 '오늘' 카드: 주일 아침에 가장 먼저 필요한
 * 출석 체크 바로가기, 오늘 생일, 앞으로 7일 일정을 한곳에 모읍니다.
 */
export function TodayCard({ dateLabel, attendance, birthdays, upcoming }: TodayCardProps) {
  const rate = attendance.total > 0 ? Math.round((attendance.present / attendance.total) * 100) : 0;

  return (
    <section aria-label="오늘" className="rounded-2xl border bg-card shadow-sm">
      <div className="flex items-baseline justify-between gap-2 px-5 pt-5">
        <h2 className="text-base font-semibold">오늘</h2>
        <span className="text-sm text-muted-foreground tabular-nums">{dateLabel}</span>
      </div>

      <div className="grid gap-4 p-5 md:grid-cols-3">
        {/* 출석 */}
        <div className="flex flex-col gap-3 rounded-xl border bg-primary/5 p-4">
          <p className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
            <ClipboardCheck className="h-4 w-4" />
            {attendance.label} 출석
          </p>
          <p className="text-2xl font-bold tracking-tight tabular-nums">
            {attendance.present}
            <span className="text-base font-medium text-muted-foreground"> / {attendance.total}명</span>
            <span className="ml-2 text-sm font-medium text-muted-foreground">({rate}%)</span>
          </p>
          <Link
            href="/attendance"
            className="mt-auto inline-flex h-11 items-center justify-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
          >
            출석 체크하러 가기
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        {/* 오늘 생일 */}
        <div className="flex flex-col gap-2 rounded-xl border p-4">
          <p className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
            <Cake className="h-4 w-4 text-pink-500" />
            오늘 생일
          </p>
          {birthdays.length > 0 ? (
            <ul className="flex flex-wrap gap-1.5">
              {birthdays.map((name) => (
                <li
                  key={name}
                  className="rounded-full bg-pink-50 px-2.5 py-1 text-sm font-medium text-pink-700 dark:bg-pink-950/40 dark:text-pink-300"
                >
                  {name}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">오늘 생일인 사람이 없습니다.</p>
          )}
        </div>

        {/* 앞으로 7일 일정 */}
        <div className="flex flex-col gap-2 rounded-xl border p-4">
          <p className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
            <CalendarDays className="h-4 w-4" />
            앞으로 7일 일정
          </p>
          {upcoming.length > 0 ? (
            <ul className="space-y-1.5">
              {upcoming.map((item) => (
                <li key={item.id} className="flex items-baseline gap-2 text-sm">
                  <span
                    className={
                      item.isToday
                        ? 'shrink-0 rounded bg-primary/10 px-1.5 text-xs font-semibold text-primary tabular-nums'
                        : 'shrink-0 text-xs text-muted-foreground tabular-nums'
                    }
                  >
                    {item.isToday ? '오늘' : item.dateLabel}
                  </span>
                  <span className="min-w-0 truncate font-medium">{item.title}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">예정된 일정이 없습니다.</p>
          )}
          <Link href="/schedule" className="mt-auto pt-1 text-xs font-medium text-primary hover:underline">
            일정 전체 보기
          </Link>
        </div>
      </div>
    </section>
  );
}
