'use server';

import { createClient } from '@/lib/supabase/server';
import { startOfWeek, subWeeks, subDays, format } from 'date-fns';
import { getKstNow } from '@/lib/date-kst';
import { ACTIVE_DEPARTMENTS } from '@/lib/departments';
import { isFeatureDisabled } from '@/lib/feature-flags';
import {
  assessAbsence,
  compareAbsentees,
  shortDateLabel,
  RECENT_WEEKS,
  BASELINE_WEEKS,
} from '@/lib/absentee-rules';
import { Database } from '@/lib/supabase/database.types';

type Department = Database['public']['Tables']['students']['Row']['department'];

const DEPARTMENTS: readonly Department[] = ACTIVE_DEPARTMENTS;

// 모든 집계는 DB 함수(supabase/migrations/20261201000000_p11_dashboard_analytics.sql)가 합니다.
// 기록을 한 줄씩 받아오면 Supabase의 1,000줄 제한에 걸려 오래된 주가 소리 없이 빠지기 때문입니다.

export interface WeeklyPoint {
  label: string;
  /** 그 주에 기록이 없으면 null (0%와 구분해서 그래프 선을 끊습니다) */
  value: number | null;
}

export interface DepartmentTrend {
  department: Department;
  points: WeeklyPoint[];
}

interface WeekBucket {
  /** 월요일 날짜 'yyyy-MM-dd' (DB의 date_trunc('week') 결과와 같은 형식) */
  key: string;
  label: string;
}

/** 한국 시간 기준 최근 N주(월요일 시작), 오래된 주 → 이번 주 순서 */
function buildWeekBuckets(weeks: number): WeekBucket[] {
  const now = getKstNow();
  const buckets: WeekBucket[] = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const start = startOfWeek(subWeeks(now, i), { weekStartsOn: 1 });
    buckets.push({ key: format(start, 'yyyy-MM-dd'), label: format(start, 'M/d') });
  }
  return buckets;
}

const emptyTrends = (buckets: WeekBucket[]): DepartmentTrend[] =>
  DEPARTMENTS.map((department) => ({ department, points: buckets.map((b) => ({ label: b.label, value: null })) }));

const keyFor = (dept: string, week: string) => `${dept}__${week}`;

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

/** 이 프로젝트의 DB 타입 정의에는 함수가 없어서, 집계 함수 결과 형태를 여기서 지정합니다. */
async function callRpc<T>(supabase: SupabaseServerClient, fn: string, args: Record<string, string>) {
  const rpc = supabase.rpc as unknown as (
    fn: string,
    args: Record<string, string>
  ) => PromiseLike<{ data: unknown; error: unknown }>;
  const { data, error } = await rpc.call(supabase, fn, args);
  return { data: (data ?? null) as T[] | null, error };
}

interface AttendanceWeeklyRow { department: string; week_start: string; present: number; total: number }
interface TalentWeeklyRow { department: string; week_start: string; net_granted: number; attendees: number }
interface StudentWeeksRow {
  student_id: number;
  name: string;
  department: string;
  present_weeks: string[] | null;
  recorded_weeks: string[] | null;
  last_counseling_date: string | null;
}
interface TalentEarnedRow {
  student_id: number;
  name: string;
  department: string;
  balance: number;
  earned_recent: number;
  earned_year: number;
}

/**
 * 최근 N주간 부서별 출석률 추이 (그 주에 출석 체크가 기록된 학생 대비 출석 비율).
 * 출석 체크를 하지 않은 주는 null입니다.
 */
export async function getDepartmentAttendanceRateTrend(weeks = 8): Promise<DepartmentTrend[]> {
  const buckets = buildWeekBuckets(weeks);

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
    return DEPARTMENTS.map((department) => ({
      department,
      points: buckets.map((b, i) => ({ label: b.label, value: 50 + ((i * 7 + department.length * 3) % 45) })),
    }));
  }

  try {
    const supabase = await createClient();
    const { data, error } = await callRpc<AttendanceWeeklyRow>(supabase, 'analytics_attendance_weekly', { p_start: buckets[0].key });
    if (error || !data) return emptyTrends(buckets);

    const table = new Map<string, { present: number; total: number }>();
    data.forEach((row) => table.set(keyFor(row.department, row.week_start), row));

    return DEPARTMENTS.map((department) => ({
      department,
      points: buckets.map((b) => {
        const entry = table.get(keyFor(department, b.key));
        return { label: b.label, value: entry && entry.total > 0 ? Math.round((entry.present / entry.total) * 100) : null };
      }),
    }));
  } catch {
    return emptyTrends(buckets);
  }
}

/**
 * 최근 N주간 부서별 "출석 인원 1명당 부여된 달란트" 추이.
 * 정정(차감)한 달란트는 원래 부여한 주에서 뺍니다. 출석 인원이 없는 주는 null입니다.
 */
export async function getDepartmentTalentPerAttendeeTrend(weeks = 8): Promise<DepartmentTrend[]> {
  const buckets = buildWeekBuckets(weeks);

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
    return DEPARTMENTS.map((department) => ({
      department,
      points: buckets.map((b, i) => ({ label: b.label, value: Math.round(((i + 1) * 3 + department.length) % 15) })),
    }));
  }

  try {
    const supabase = await createClient();
    const { data, error } = await callRpc<TalentWeeklyRow>(supabase, 'analytics_talent_weekly', { p_start: buckets[0].key });
    if (error || !data) return emptyTrends(buckets);

    const table = new Map<string, { net_granted: number; attendees: number }>();
    data.forEach((row) => table.set(keyFor(row.department, row.week_start), row));

    return DEPARTMENTS.map((department) => ({
      department,
      points: buckets.map((b) => {
        const entry = table.get(keyFor(department, b.key));
        if (!entry || entry.attendees <= 0) return { label: b.label, value: null };
        return { label: b.label, value: Math.round((Math.max(0, entry.net_granted) / entry.attendees) * 10) / 10 };
      }),
    }));
  } catch {
    return emptyTrends(buckets);
  }
}

export interface FrequentAbsentee {
  id: number;
  name: string;
  department: Department;
  /** 최근 4주 중 결석한 주 */
  absentWeeks: number;
  /** 최근 4주 중 출석 체크 기록이 있는 주 */
  recordedWeeks: number;
  /** 연속 결석 주 수 */
  streak: number;
  /** 평소(그 전 12주) 출석률 %, 기록이 부족하면 null */
  baselineRate: number | null;
  /** 최근 4주 출석률 % */
  recentRate: number | null;
  /** 평소엔 잘 나오다 최근 크게 줄었는지 */
  dropped: boolean;
  lastPresentLabel: string | null;
  /** 최근 4주 안에 상담한 날짜 'M/d' (없으면 null) */
  followUpLabel: string | null;
  followUpDate: string | null;
}

/**
 * 출석이 뜸해진 학생: 최근 4주 중 2주 이상 결석했거나 3주 이상 연속 결석한 재적 학생.
 * 평소(그 전 12주) 출석률과 비교하고, 상담록을 쓰는 경우 최근 상담 여부도 함께 돌려줍니다.
 */
export async function getFrequentAbsentees(): Promise<FrequentAbsentee[]> {
  const buckets = buildWeekBuckets(RECENT_WEEKS + BASELINE_WEEKS);
  const counselingEnabled = !isFeatureDisabled('counseling');

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
    return [
      {
        id: 1, name: '홍길동', department: '어린이부', absentWeeks: 3, recordedWeeks: 4, streak: 3,
        baselineRate: 92, recentRate: 25, dropped: true, lastPresentLabel: buckets[12].label, followUpLabel: null, followUpDate: null,
      },
      {
        id: 2, name: '이순신', department: '청소년부', absentWeeks: 2, recordedWeeks: 4, streak: 1,
        baselineRate: 50, recentRate: 50, dropped: false, lastPresentLabel: buckets[14].label, followUpLabel: null, followUpDate: null,
      },
    ];
  }

  try {
    const supabase = await createClient();
    const { data, error } = await callRpc<StudentWeeksRow>(supabase, 'analytics_student_attendance_weeks', { p_start: buckets[0].key });
    if (error || !data) return [];

    const weeks = buckets.map((b) => b.key);
    const results: FrequentAbsentee[] = [];

    data.forEach((row) => {
      const a = assessAbsence(
        {
          presentWeeks: row.present_weeks ?? [],
          recordedWeeks: row.recorded_weeks ?? [],
          lastCounselingDate: counselingEnabled ? row.last_counseling_date : null,
        },
        weeks
      );
      if (!a.include) return;
      results.push({
        id: row.student_id,
        name: row.name,
        department: row.department as Department,
        absentWeeks: a.recentAbsent,
        recordedWeeks: a.recentRecorded,
        streak: a.streak,
        baselineRate: a.baselineRate,
        recentRate: a.recentRate,
        dropped: a.dropped,
        lastPresentLabel: a.lastPresentWeek ? shortDateLabel(a.lastPresentWeek) : null,
        followUpLabel: a.followUpDate ? shortDateLabel(a.followUpDate) : null,
        followUpDate: a.followUpDate,
      });
    });

    results.sort((x, y) => compareAbsentees(x, y, counselingEnabled));
    return results;
  } catch {
    return [];
  }
}

export interface TalentRankingStudent {
  name: string;
  department: Department;
  /** 지금 남아 있는 달란트 (사용하면 줄어듭니다) */
  balance: number;
  /** 최근 4주 동안 받은 달란트 (정정분 제외) */
  earnedRecent: number;
  /** 올해 받은 달란트 (정정분 제외) */
  earnedYear: number;
}

/**
 * 재적 학생 전체의 받은 달란트(최근 4주 / 올해)와 현재 잔액.
 * 잔액 순위는 달란트를 사용한 학생이 내려가고 오래 다닌 학생이 계속 위에 있어,
 * '획득 순위'는 기간 안에 받은 달란트로 매깁니다.
 */
export async function getTalentRanking(): Promise<TalentRankingStudent[]> {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
    const names = ['홍길동', '이순신', '유관순', '안중근', '신사임당'];
    return names.map((name, i) => ({
      name,
      department: DEPARTMENTS[i % DEPARTMENTS.length],
      balance: 50 - i * 7,
      earnedRecent: 12 - i * 2,
      earnedYear: 120 - i * 15,
    }));
  }

  try {
    const now = getKstNow();
    const recentStart = format(subDays(now, RECENT_WEEKS * 7 - 1), 'yyyy-MM-dd');
    const yearStart = `${now.getFullYear()}-01-01`;

    const supabase = await createClient();
    const { data, error } = await callRpc<TalentEarnedRow>(supabase, 'analytics_talent_earned', {
      p_recent_start: recentStart,
      p_year_start: yearStart,
    });
    if (error || !data) return [];

    return data.map((row) => ({
      name: row.name,
      department: row.department as Department,
      balance: row.balance,
      earnedRecent: row.earned_recent,
      earnedYear: row.earned_year,
    }));
  } catch {
    return [];
  }
}
