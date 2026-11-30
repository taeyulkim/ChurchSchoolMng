/**
 * '출석이 뜸해진 학생' 판단 규칙.
 * 주(週)는 월요일 날짜 문자열('yyyy-MM-dd')로 나타냅니다.
 * 출석 체크 기록이 없는 주(부서가 그 주 체크를 안 했거나, 아직 등록 전)는 결석으로 세지 않습니다.
 */

export const RECENT_WEEKS = 4;
export const BASELINE_WEEKS = 12;
/** 최근 4주 중 이 주 수 이상 결석하면 목록에 올립니다. */
export const MIN_RECENT_ABSENCES = 2;
/** 이 주 수 이상 연속 결석하면 목록에 올리고 강조합니다. */
export const STREAK_ALERT = 3;
/** 평소 출석률이 이 이상이던 학생이 */
const DROP_BASELINE_MIN = 0.75;
/** 최근 출석률이 이 이하로 떨어지면 '평소보다 급감'으로 표시합니다. */
const DROP_RECENT_MAX = 0.5;
/** 평소 출석률을 계산하려면 기록이 있는 주가 이만큼은 있어야 합니다. */
const MIN_BASELINE_RECORDED = 4;

export interface StudentWeeks {
  presentWeeks: string[];
  recordedWeeks: string[];
  lastCounselingDate: string | null;
}

export interface AbsenceAssessment {
  recentRecorded: number;
  recentAbsent: number;
  /** 가장 최근 기록부터 거꾸로 센 연속 결석 주 수 */
  streak: number;
  /** 평소(최근 4주 이전 12주) 출석률 %, 기록이 부족하면 null */
  baselineRate: number | null;
  /** 최근 4주 출석률 %, 기록이 없으면 null */
  recentRate: number | null;
  /** 평소엔 잘 나오다가 최근 크게 줄었는지 */
  dropped: boolean;
  lastPresentWeek: string | null;
  /** 최근 4주 안에 상담 기록이 있으면 그 날짜 */
  followUpDate: string | null;
  include: boolean;
}

/** weeks: 오래된 주 → 이번 주 순서의 월요일 날짜 목록 (보통 16주) */
export function assessAbsence(student: StudentWeeks, weeks: string[]): AbsenceAssessment {
  const present = new Set(student.presentWeeks);
  const recorded = new Set(student.recordedWeeks);

  const recentWeeks = weeks.slice(-RECENT_WEEKS);
  const baseWeeks = weeks.slice(0, -RECENT_WEEKS);

  const recentRecorded = recentWeeks.filter((w) => recorded.has(w)).length;
  const recentPresent = recentWeeks.filter((w) => present.has(w)).length;
  const recentAbsent = recentRecorded - recentPresent;

  const baseRecorded = baseWeeks.filter((w) => recorded.has(w)).length;
  const basePresent = baseWeeks.filter((w) => present.has(w)).length;

  let streak = 0;
  for (let i = weeks.length - 1; i >= 0; i--) {
    const w = weeks[i];
    if (!recorded.has(w)) continue;
    if (present.has(w)) break;
    streak += 1;
  }

  let lastPresentWeek: string | null = null;
  for (let i = weeks.length - 1; i >= 0; i--) {
    if (present.has(weeks[i])) {
      lastPresentWeek = weeks[i];
      break;
    }
  }

  const baselineRatio = baseRecorded >= MIN_BASELINE_RECORDED ? basePresent / baseRecorded : null;
  const recentRatio = recentRecorded > 0 ? recentPresent / recentRecorded : null;
  const dropped =
    baselineRatio !== null && recentRatio !== null && baselineRatio >= DROP_BASELINE_MIN && recentRatio <= DROP_RECENT_MAX;

  const windowStart = recentWeeks[0];
  const followUpDate =
    student.lastCounselingDate && windowStart && student.lastCounselingDate >= windowStart
      ? student.lastCounselingDate
      : null;

  return {
    recentRecorded,
    recentAbsent,
    streak,
    baselineRate: baselineRatio === null ? null : Math.round(baselineRatio * 100),
    recentRate: recentRatio === null ? null : Math.round(recentRatio * 100),
    dropped,
    lastPresentWeek,
    followUpDate,
    include: recentAbsent >= MIN_RECENT_ABSENCES || streak >= STREAK_ALERT,
  };
}

export interface RankableAbsentee {
  name: string;
  streak: number;
  dropped: boolean;
  absentWeeks: number;
  followUpDate: string | null;
}

/**
 * 먼저 챙겨야 할 학생이 위로 오도록 정렬합니다.
 * 상담록을 쓰는 경우 아직 상담 기록이 없는 학생 → 연속 결석이 긴 학생 → 평소보다 급감한 학생 → 결석 주가 많은 학생 순.
 */
export function compareAbsentees(a: RankableAbsentee, b: RankableAbsentee, counselingEnabled: boolean): number {
  if (counselingEnabled) {
    const aNeeds = a.followUpDate ? 1 : 0;
    const bNeeds = b.followUpDate ? 1 : 0;
    if (aNeeds !== bNeeds) return aNeeds - bNeeds;
  }
  if (a.streak !== b.streak) return b.streak - a.streak;
  if (a.dropped !== b.dropped) return a.dropped ? -1 : 1;
  if (a.absentWeeks !== b.absentWeeks) return b.absentWeeks - a.absentWeeks;
  return a.name.localeCompare(b.name, 'ko');
}

/** 'yyyy-MM-dd' → 'M/d' */
export function shortDateLabel(date: string): string {
  const [, m, d] = date.split('-');
  return `${Number(m)}/${Number(d)}`;
}
