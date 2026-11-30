/**
 * 대시보드 출석 분석 계산 규칙 (DB에서 받은 집계를 화면용 숫자로 바꿉니다).
 * 주(週)는 월요일 날짜 문자열('yyyy-MM-dd')로 나타냅니다.
 */
import { addWeeks, format, parseISO, startOfWeek } from 'date-fns';

// ─────────────────────────────────────────────
// 1) 평소 범위 띠 (관리도, p-chart)
// ─────────────────────────────────────────────

/** 평소 범위 폭: 평균 ± 2 × 표준오차. 약 95%의 주가 이 안에 들어옵니다. */
export const BAND_Z = 2;
/** 평소 출석률을 계산하려면 기록이 있는 주가 이만큼은 있어야 합니다. */
export const MIN_BAND_WEEKS = 4;

export interface WeekCount {
  present: number;
  total: number;
}

export type BandFlag = 'low' | 'high' | null;

export interface BandedWeek {
  /** 출석률 %, 기록이 없으면 null */
  value: number | null;
  /** 예: '12/24명' */
  detail: string | null;
  band: { low: number; high: number } | null;
  flag: BandFlag;
}

export interface AttendanceBandResult {
  /** 평소 출석률 % (기간 전체를 합친 값), 기록이 부족하면 null */
  baseline: number | null;
  weeks: BandedWeek[];
}

/**
 * counts: 오래된 주 → 이번 주 순서의 주별 출석 집계 (기록 없는 주는 null)
 * displayCount: 뒤에서부터 화면에 보여줄 주 수. 평소 출석률은 counts 전체로 계산합니다.
 *
 * 부서 인원이 적으면 한두 명 차이로도 출석률이 크게 흔들리므로,
 * 그 주 인원(n)에 맞춰 "우연히 흔들릴 수 있는 범위"를 계산해 띠로 보여주고
 * 띠를 벗어난 주만 평소보다 낮음/높음으로 표시합니다.
 */
export function computeAttendanceBand(counts: (WeekCount | null)[], displayCount: number): AttendanceBandResult {
  const recorded = counts.filter((c): c is WeekCount => c !== null && c.total > 0);
  const present = recorded.reduce((sum, c) => sum + c.present, 0);
  const total = recorded.reduce((sum, c) => sum + c.total, 0);
  const p = recorded.length >= MIN_BAND_WEEKS && total > 0 ? present / total : null;

  const weeks = counts.slice(-displayCount).map((c): BandedWeek => {
    if (!c || c.total <= 0) return { value: null, detail: null, band: null, flag: null };
    const value = Math.round((c.present / c.total) * 100);
    const detail = `${c.present}/${c.total}명`;
    if (p === null) return { value, detail, band: null, flag: null };

    const se = Math.sqrt((p * (1 - p)) / c.total);
    const low = Math.max(0, Math.round((p - BAND_Z * se) * 100));
    const high = Math.min(100, Math.round((p + BAND_Z * se) * 100));
    const flag: BandFlag = value < low ? 'low' : value > high ? 'high' : null;
    return { value, detail, band: { low, high }, flag };
  });

  return { baseline: p === null ? null : Math.round(p * 100), weeks };
}

// ─────────────────────────────────────────────
// 2) 출석 유형 분류
// ─────────────────────────────────────────────

export type SegmentKey = 'steady' | 'irregular' | 'fading' | 'lost';

export const SEGMENTS: { key: SegmentKey; label: string; rule: string }[] = [
  { key: 'steady', label: '꾸준', rule: '75% 이상' },
  { key: 'irregular', label: '간헐', rule: '40~74%' },
  { key: 'fading', label: '뜸해짐', rule: '40% 미만' },
  { key: 'lost', label: '장기결석', rule: '출석 없음' },
];

/** 분류 기간 (주) - 최근 8주와 그 전 8주를 비교합니다 */
export const SEGMENT_WINDOW = 8;
/** 기간 안에 기록이 이보다 적으면 분류하지 않습니다 (새로 온 학생 등) */
const MIN_SEGMENT_RECORDED = 2;

export function classifyAttendance(present: Set<string>, recorded: Set<string>, windowWeeks: string[]): SegmentKey | null {
  const r = windowWeeks.filter((w) => recorded.has(w)).length;
  if (r < MIN_SEGMENT_RECORDED) return null;
  const p = windowWeeks.filter((w) => present.has(w)).length;
  if (p === 0) return 'lost';
  const rate = p / r;
  if (rate >= 0.75) return 'steady';
  if (rate >= 0.4) return 'irregular';
  return 'fading';
}

export type SegmentCounts = Record<SegmentKey, number>;

export interface DepartmentSegments {
  department: string;
  current: SegmentCounts;
  previous: SegmentCounts;
  /** 최근 8주 기록이 부족해 분류하지 않은 학생 수 */
  unclassified: number;
}

const emptyCounts = (): SegmentCounts => ({ steady: 0, irregular: 0, fading: 0, lost: 0 });

/**
 * weeks: 오래된 주 → 이번 주 순서의 16주. 뒤 8주로 지금 유형을, 앞 8주로 8주 전 유형을 정합니다.
 */
export function summarizeSegments(
  students: { department: string; presentWeeks: string[]; recordedWeeks: string[] }[],
  weeks: string[],
  departments: readonly string[]
): DepartmentSegments[] {
  const currentWindow = weeks.slice(-SEGMENT_WINDOW);
  const previousWindow = weeks.slice(-SEGMENT_WINDOW * 2, -SEGMENT_WINDOW);
  const byDept = new Map<string, DepartmentSegments>(
    departments.map((d) => [d, { department: d, current: emptyCounts(), previous: emptyCounts(), unclassified: 0 }])
  );

  students.forEach((s) => {
    const entry = byDept.get(s.department);
    if (!entry) return;
    const present = new Set(s.presentWeeks);
    const recorded = new Set(s.recordedWeeks);
    const now = classifyAttendance(present, recorded, currentWindow);
    if (now) entry.current[now] += 1;
    else entry.unclassified += 1;
    const before = classifyAttendance(present, recorded, previousWindow);
    if (before) entry.previous[before] += 1;
  });

  return departments.map((d) => byDept.get(d)!);
}

// ─────────────────────────────────────────────
// 3) 새 친구 정착률 (코호트)
// ─────────────────────────────────────────────

/** 등록 후 몇 주째에 정착 여부를 보는지 */
export const RETENTION_MILESTONES = [4, 8, 12] as const;
/** 몇 개월 치 등록 월을 보여주는지 */
export const RETENTION_MONTHS = 6;

export interface NewStudent {
  department: string;
  registeredOn: string;
  presentWeeks: string[];
}

export interface MilestoneResult {
  weeks: number;
  /** 이 시점까지 시간이 지나 판단할 수 있는 학생 수 */
  measured: number;
  /** 그중 정착한(해당 시점 직전 4주 안에 한 번 이상 출석한) 학생 수 */
  retained: number;
}

export interface CohortRow {
  /** 'yyyy-MM' */
  month: string;
  label: string;
  total: number;
  milestones: MilestoneResult[];
}

const mondayOf = (date: string) => format(startOfWeek(parseISO(date), { weekStartsOn: 1 }), 'yyyy-MM-dd');

/**
 * 등록 후 N주째 정착 = 등록 주 기준 N-3주째 ~ N주째(4주 동안)에 한 번 이상 출석.
 * 그 4주가 모두 지나야(이번 주보다 앞서야) 판단합니다.
 */
export function retentionAt(student: NewStudent, weeks: number, currentWeek: string): boolean | null {
  const regWeek = parseISO(mondayOf(student.registeredOn));
  const windowWeeks = [3, 2, 1, 0].map((back) => format(addWeeks(regWeek, weeks - back), 'yyyy-MM-dd'));
  if (windowWeeks[windowWeeks.length - 1] >= currentWeek) return null;
  const present = new Set(student.presentWeeks);
  return windowWeeks.some((w) => present.has(w));
}

/** 등록 월별 정착률. 최근 월이 위로 오고, 마지막에 '전체' 행을 붙입니다. */
export function computeRetention(students: NewStudent[], currentWeek: string, currentYear: number): CohortRow[] {
  const byMonth = new Map<string, NewStudent[]>();
  students.forEach((s) => {
    const month = s.registeredOn.slice(0, 7);
    byMonth.set(month, [...(byMonth.get(month) ?? []), s]);
  });

  const summarize = (group: NewStudent[]): MilestoneResult[] =>
    RETENTION_MILESTONES.map((weeks) => {
      const results = group.map((s) => retentionAt(s, weeks, currentWeek)).filter((r): r is boolean => r !== null);
      return { weeks, measured: results.length, retained: results.filter(Boolean).length };
    });

  const rows: CohortRow[] = [...byMonth.keys()]
    .sort((a, b) => b.localeCompare(a))
    .map((month) => {
      const [y, m] = month.split('-').map(Number);
      const label = y === currentYear ? `${m}월` : `${String(y).slice(2)}년 ${m}월`;
      const group = byMonth.get(month)!;
      return { month, label, total: group.length, milestones: summarize(group) };
    });

  if (rows.length > 1) {
    rows.push({ month: 'all', label: '전체', total: students.length, milestones: summarize(students) });
  }
  return rows;
}
