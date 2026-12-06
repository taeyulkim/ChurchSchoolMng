export type DutyRole = 'prayer' | 'offering' | 'sermon' | 'benediction' | 'announcement';

/** 주보에 실리는 순서 그대로입니다. source는 기본 선택 목록(교사/학생)입니다. */
export const DUTY_ROLES: readonly { key: DutyRole; label: string; source: 'teacher' | 'student' }[] = [
  { key: 'prayer', label: '예배기도', source: 'teacher' },
  { key: 'offering', label: '헌금위원', source: 'student' },
  { key: 'sermon', label: '설교', source: 'teacher' },
  { key: 'benediction', label: '축도', source: 'teacher' },
  { key: 'announcement', label: '광고/환영', source: 'teacher' },
];

export interface DutyValue {
  profile_id: string | null;
  student_id: number | null;
  name: string;
}

/** 키는 'yyyy-MM-dd|role' */
export type DutyMap = Record<string, DutyValue>;

export interface DutyChange {
  duty_date: string;
  role: DutyRole;
  /** null이면 그 칸을 비웁니다. */
  value: DutyValue | null;
}

const REPEATED_ROLES: DutyRole[] = ['sermon', 'benediction', 'announcement'];

export function dutyKey(date: string, role: DutyRole): string {
  return `${date}|${role}`;
}

/** month는 1~12. 실행 환경의 시간대와 무관하게 달력 날짜로 계산합니다. */
export function sundaysOfMonth(year: number, month: number): string[] {
  const first = new Date(Date.UTC(year, month - 1, 1));
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const sundays: string[] = [];
  for (let day = 1 + ((7 - first.getUTCDay()) % 7); day <= days; day += 7) {
    sundays.push(`${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`);
  }
  return sundays;
}

function sameDuty(a?: DutyValue, b?: DutyValue): boolean {
  if (!a || !b) return a === b;
  return a.name === b.name && a.profile_id === b.profile_id && a.student_id === b.student_id;
}

/** 저장된 값과 달라진 칸만 돌려줍니다. 다른 사람이 고친 칸을 덮어쓰지 않기 위해서입니다. */
export function diffDuties(saved: DutyMap, draft: DutyMap): DutyChange[] {
  return [...new Set([...Object.keys(saved), ...Object.keys(draft)])]
    .filter((key) => !sameDuty(saved[key], draft[key]))
    .sort()
    .map((key) => {
      const [duty_date, role] = key.split('|');
      return { duty_date, role: role as DutyRole, value: draft[key] ?? null };
    });
}

/** 지난달 마지막으로 맡은 설교·축도·광고 담당자를 이번 달 빈칸에만 채웁니다. */
export function fillFromPreviousMonth(draft: DutyMap, year: number, month: number): DutyMap {
  const previous = month === 1 ? sundaysOfMonth(year - 1, 12) : sundaysOfMonth(year, month - 1);
  const result = { ...draft };
  for (const role of REPEATED_ROLES) {
    const lastDate = previous.filter((date) => draft[dutyKey(date, role)]).at(-1);
    if (!lastDate) continue;
    for (const date of sundaysOfMonth(year, month)) {
      result[dutyKey(date, role)] ??= draft[dutyKey(lastDate, role)];
    }
  }
  return result;
}

/** 그 해 학생별 헌금위원 횟수 */
export function offeringCounts(map: DutyMap, year: number): Map<number, number> {
  const counts = new Map<number, number>();
  for (const [key, value] of Object.entries(map)) {
    if (!key.startsWith(`${year}-`) || !key.endsWith('|offering') || value.student_id === null) continue;
    counts.set(value.student_id, (counts.get(value.student_id) ?? 0) + 1);
  }
  return counts;
}
