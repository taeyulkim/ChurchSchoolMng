'use server';

import { createClient } from '@/lib/supabase/server';
import { startOfWeek, subWeeks, subDays, subMonths, startOfMonth, format, parseISO } from 'date-fns';
import { getKstNow, getKstDateString } from '@/lib/date-kst';
import { ACTIVE_DEPARTMENTS } from '@/lib/departments';
import { isFeatureDisabled } from '@/lib/feature-flags';
import {
  assessAbsence,
  compareAbsentees,
  shortDateLabel,
  RECENT_WEEKS,
  BASELINE_WEEKS,
} from '@/lib/absentee-rules';
import {
  computeAttendanceBand,
  summarizeSegments,
  computeRetention,
  SEGMENT_WINDOW,
  RETENTION_MONTHS,
  type BandFlag,
  type DepartmentSegments,
  type CohortRow,
} from '@/lib/attendance-insights';
import { PASSBOOK_COLUMNS } from '@/lib/talent-categories';
import { Database } from '@/lib/supabase/database.types';

type Department = Database['public']['Tables']['students']['Row']['department'];

const DEPARTMENTS: readonly Department[] = ACTIVE_DEPARTMENTS;

// 모든 집계는 DB 함수(supabase/migrations/20261201000000_p11_dashboard_analytics.sql,
// 20261202000000_p11_dashboard_insights.sql)가 합니다.
// 기록을 한 줄씩 받아오면 Supabase의 1,000줄 제한에 걸려 오래된 주가 소리 없이 빠지기 때문입니다.

export interface WeeklyPoint {
  label: string;
  /** 그 주에 기록이 없으면 null (0%와 구분해서 그래프 선을 끊습니다) */
  value: number | null;
  /** 예: '12/24명' */
  detail?: string | null;
  /** 평소 범위 (이 안이면 우연한 흔들림으로 봅니다) */
  band?: { low: number; high: number } | null;
  /** 평소 범위를 벗어난 주 */
  flag?: BandFlag;
  /** 그 주의 행사 */
  events?: string[];
}

export interface DepartmentTrend {
  department: Department;
  points: WeeklyPoint[];
  /** 평소 출석률 % (최근 20주를 합친 값), 기록이 부족하면 null */
  baseline?: number | null;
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
interface TalentCategoryRow { department: string; week_start: string; category: string; net_granted: number }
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
interface NewStudentRow { student_id: number; department: string; registered_on: string; present_weeks: string[] | null }
interface EventRow { title: string; event_date: string; type: string | null; department: string | null }

/** 평소 출석률을 계산할 때 화면에 보이는 주보다 더 앞의 주까지 씁니다 */
const BAND_HISTORY_WEEKS = 12;

/**
 * 최근 N주 일정 중 출석에 영향을 줄 만한 행사(교사 회의 제외)를 부서·주별로 모읍니다.
 * 부서가 지정되지 않은 행사는 모든 부서에 표시합니다.
 */
async function getEventsByWeek(supabase: SupabaseServerClient, buckets: WeekBucket[]) {
  const map = new Map<string, string[]>();
  try {
    const startIso = new Date(`${buckets[0].key}T00:00:00+09:00`).toISOString();
    const { data, error } = await supabase
      .from('events')
      .select('title, event_date, type, department')
      .gte('event_date', startIso)
      .neq('type', 'meeting')
      .order('event_date', { ascending: true });
    if (error || !data) return map;

    const weekKeys = new Set(buckets.map((b) => b.key));
    (data as unknown as EventRow[]).forEach((e) => {
      const kstDate = getKstDateString(new Date(e.event_date));
      const week = format(startOfWeek(parseISO(kstDate), { weekStartsOn: 1 }), 'yyyy-MM-dd');
      if (!weekKeys.has(week)) return;
      const targets = e.department ? [e.department] : DEPARTMENTS;
      targets.forEach((dept) => {
        const key = keyFor(dept, week);
        map.set(key, [...(map.get(key) ?? []), e.title]);
      });
    });
  } catch {
    // 일정을 못 불러와도 출석 그래프는 그대로 보여줍니다.
  }
  return map;
}

/**
 * 최근 N주간 부서별 출석률 추이 (그 주에 출석 체크가 기록된 학생 대비 출석 비율).
 * - 출석 체크를 하지 않은 주는 null입니다.
 * - 최근 20주를 합친 평소 출석률과, 그 주 인원에 맞춘 평소 범위(띠)를 함께 돌려줍니다.
 * - 그 주의 행사(교사 회의 제외)를 함께 돌려줍니다.
 */
export async function getDepartmentAttendanceRateTrend(weeks = 8): Promise<DepartmentTrend[]> {
  const allBuckets = buildWeekBuckets(weeks + BAND_HISTORY_WEEKS);
  const buckets = allBuckets.slice(-weeks);

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
    return DEPARTMENTS.map((department) => ({
      department,
      baseline: 70,
      points: buckets.map((b, i) => ({
        label: b.label,
        value: 50 + ((i * 7 + department.length * 3) % 45),
        band: { low: 55, high: 85 },
        flag: null,
      })),
    }));
  }

  try {
    const supabase = await createClient();
    const [{ data, error }, events] = await Promise.all([
      callRpc<AttendanceWeeklyRow>(supabase, 'analytics_attendance_weekly', { p_start: allBuckets[0].key }),
      getEventsByWeek(supabase, buckets),
    ]);
    if (error || !data) return emptyTrends(buckets);

    const table = new Map<string, { present: number; total: number }>();
    data.forEach((row) => table.set(keyFor(row.department, row.week_start), row));

    return DEPARTMENTS.map((department) => {
      const counts = allBuckets.map((b) => table.get(keyFor(department, b.key)) ?? null);
      const banded = computeAttendanceBand(counts, weeks);
      return {
        department,
        baseline: banded.baseline,
        points: buckets.map((b, i) => ({
          label: b.label,
          ...banded.weeks[i],
          events: events.get(keyFor(department, b.key)) ?? [],
        })),
      };
    });
  } catch {
    return emptyTrends(buckets);
  }
}

export interface CategoryAmount {
  category: string;
  label: string;
  /** 출석 1명당 달란트 */
  value: number;
}

export interface TalentCategoryWeek {
  label: string;
  /** 출석 인원이 없으면 null */
  total: number | null;
  parts: CategoryAmount[];
}

export interface DepartmentTalentCategories {
  department: Department;
  weeks: TalentCategoryWeek[];
  /** 기간 전체 평균 (출석 1명당, 항목별) */
  average: CategoryAmount[];
  averageTotal: number | null;
}

const TALENT_CATEGORIES = PASSBOOK_COLUMNS.map((c) => ({ category: c.key as string, label: c.label }));
const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * 최근 N주간 부서별·항목별 "출석 인원 1명당 부여된 달란트".
 * 정정한 달란트는 원래 부여한 주·항목에서 뺍니다. 출석 인원이 없는 주는 null입니다.
 * 출석 달란트는 거의 모든 학생에게 같이 붙으므로, 항목별로 나눠야 부서별 운영 차이가 보입니다.
 */
export async function getDepartmentTalentByCategory(weeks = 8): Promise<DepartmentTalentCategories[]> {
  const buckets = buildWeekBuckets(weeks);
  const empty = (): DepartmentTalentCategories[] =>
    DEPARTMENTS.map((department) => ({
      department,
      weeks: buckets.map((b) => ({ label: b.label, total: null, parts: [] })),
      average: [],
      averageTotal: null,
    }));

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
    return DEPARTMENTS.map((department, d) => {
      const parts = TALENT_CATEGORIES.map((c, i) => ({ ...c, value: i === 0 ? 2 : round1(((i + d) % 3) * 0.3) }));
      const total = round1(parts.reduce((s, p) => s + p.value, 0));
      return { department, weeks: buckets.map((b) => ({ label: b.label, total, parts })), average: parts, averageTotal: total };
    });
  }

  try {
    const supabase = await createClient();
    const [categoryRes, attendeeRes] = await Promise.all([
      callRpc<TalentCategoryRow>(supabase, 'analytics_talent_weekly_by_category', { p_start: buckets[0].key }),
      callRpc<TalentWeeklyRow>(supabase, 'analytics_talent_weekly', { p_start: buckets[0].key }),
    ]);
    if (categoryRes.error || attendeeRes.error || !categoryRes.data || !attendeeRes.data) return empty();

    const attendees = new Map<string, number>();
    attendeeRes.data.forEach((row) => attendees.set(keyFor(row.department, row.week_start), row.attendees));
    const amounts = new Map<string, number>();
    categoryRes.data.forEach((row) => {
      const category = TALENT_CATEGORIES.some((c) => c.category === row.category) ? row.category : 'other';
      const key = `${keyFor(row.department, row.week_start)}__${category}`;
      amounts.set(key, (amounts.get(key) ?? 0) + row.net_granted);
    });

    return DEPARTMENTS.map((department) => {
      let attendeeSum = 0;
      const categorySums = new Map<string, number>();

      const weekRows = buckets.map((b) => {
        const n = attendees.get(keyFor(department, b.key)) ?? 0;
        if (n <= 0) return { label: b.label, total: null, parts: [] };
        attendeeSum += n;
        const parts = TALENT_CATEGORIES.map((c) => {
          const amount = Math.max(0, amounts.get(`${keyFor(department, b.key)}__${c.category}`) ?? 0);
          categorySums.set(c.category, (categorySums.get(c.category) ?? 0) + amount);
          return { ...c, value: round1(amount / n) };
        });
        return { label: b.label, total: round1(parts.reduce((s, p) => s + p.value, 0)), parts };
      });

      const average =
        attendeeSum > 0
          ? TALENT_CATEGORIES.map((c) => ({ ...c, value: round1((categorySums.get(c.category) ?? 0) / attendeeSum) }))
          : [];
      return {
        department,
        weeks: weekRows,
        average,
        averageTotal: attendeeSum > 0 ? round1(average.reduce((s, p) => s + p.value, 0)) : null,
      };
    });
  } catch {
    return empty();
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

export interface StudentAttendanceInsights {
  /** 출석이 뜸해진 학생 */
  absentees: FrequentAbsentee[];
  /** 부서별 출석 유형 (최근 8주 / 그 전 8주) */
  segments: DepartmentSegments[];
}

/**
 * 재적 학생의 최근 16주 출석으로 두 가지를 계산합니다 (DB 조회 한 번).
 * - 출석이 뜸해진 학생: 최근 4주 중 2주 이상 결석했거나 3주 이상 연속 결석.
 *   평소(그 전 12주) 출석률과 비교하고, 상담록을 쓰는 경우 최근 상담 여부도 함께 돌려줍니다.
 * - 출석 유형: 꾸준 / 간헐 / 뜸해짐 / 장기결석, 최근 8주와 그 전 8주.
 */
export async function getStudentAttendanceInsights(): Promise<StudentAttendanceInsights> {
  const totalWeeks = Math.max(RECENT_WEEKS + BASELINE_WEEKS, SEGMENT_WINDOW * 2);
  const buckets = buildWeekBuckets(totalWeeks);
  const counselingEnabled = !isFeatureDisabled('counseling');

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
    return {
      absentees: [
        {
          id: 1, name: '홍길동', department: '어린이부', absentWeeks: 3, recordedWeeks: 4, streak: 3,
          baselineRate: 92, recentRate: 25, dropped: true, lastPresentLabel: buckets[12].label, followUpLabel: null, followUpDate: null,
        },
        {
          id: 2, name: '이순신', department: '청소년부', absentWeeks: 2, recordedWeeks: 4, streak: 1,
          baselineRate: 50, recentRate: 50, dropped: false, lastPresentLabel: buckets[14].label, followUpLabel: null, followUpDate: null,
        },
      ],
      segments: DEPARTMENTS.map((department, i) => ({
        department,
        current: { steady: 12 + i, irregular: 5, fading: 3, lost: 1 },
        previous: { steady: 11 + i, irregular: 6, fading: 2, lost: 1 },
        unclassified: 1,
      })),
    };
  }

  const empty: StudentAttendanceInsights = { absentees: [], segments: summarizeSegments([], [], DEPARTMENTS) };

  try {
    const supabase = await createClient();
    const { data, error } = await callRpc<StudentWeeksRow>(supabase, 'analytics_student_attendance_weeks', { p_start: buckets[0].key });
    if (error || !data) return empty;

    const weeks = buckets.map((b) => b.key);
    const absentees: FrequentAbsentee[] = [];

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
      absentees.push({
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
    absentees.sort((x, y) => compareAbsentees(x, y, counselingEnabled));

    const segments = summarizeSegments(
      data.map((row) => ({
        department: row.department,
        presentWeeks: row.present_weeks ?? [],
        recordedWeeks: row.recorded_weeks ?? [],
      })),
      weeks,
      DEPARTMENTS
    );

    return { absentees, segments };
  } catch {
    return empty;
  }
}

/**
 * 새 친구 정착률: 최근 6개월 동안 등록한 새 친구를 등록 월별로 묶어,
 * 등록 후 4·8·12주째(직전 4주 안에 한 번 이상 출석)에도 나오는 비율을 계산합니다.
 * 처음 시스템에 한꺼번에 넣은 기존 학생은 빼기 위해 첫 출석 체크 이후 등록한 학생만 셉니다(DB 함수).
 */
export async function getNewStudentRetention(): Promise<CohortRow[]> {
  const now = getKstNow();
  const currentWeek = format(startOfWeek(now, { weekStartsOn: 1 }), 'yyyy-MM-dd');

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
    return [
      { month: '2026-11', label: '11월', total: 3, milestones: [{ weeks: 4, measured: 1, retained: 1 }, { weeks: 8, measured: 0, retained: 0 }, { weeks: 12, measured: 0, retained: 0 }] },
      { month: '2026-09', label: '9월', total: 4, milestones: [{ weeks: 4, measured: 4, retained: 3 }, { weeks: 8, measured: 4, retained: 2 }, { weeks: 12, measured: 2, retained: 1 }] },
    ];
  }

  try {
    const since = format(startOfMonth(subMonths(now, RETENTION_MONTHS - 1)), 'yyyy-MM-dd');
    const supabase = await createClient();
    const { data, error } = await callRpc<NewStudentRow>(supabase, 'analytics_new_students', { p_since: since });
    if (error || !data) return [];

    return computeRetention(
      data.map((row) => ({ department: row.department, registeredOn: row.registered_on, presentWeeks: row.present_weeks ?? [] })),
      currentWeek,
      now.getFullYear()
    );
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
