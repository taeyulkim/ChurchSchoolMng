/**
 * 디사이플 포인트(DP) 계산. 어린이부 전용이며 달란트와 따로 센다.
 * 기록은 DB 함수로만 쓰고, 여기서는 화면에 필요한 합계와 차이만 계산한다.
 */

export const DP_WEEKLY_CODES = ['attendance', 'early', 'bible', 'note', 'verse'] as const;
export type DpWeeklyCode = (typeof DP_WEEKLY_CODES)[number];

/** 기타 지급에서 고르는 항목 (manual = 직접 입력) */
export const DP_EXTRA_CODES = ['goldenbell', 'quiz', 'invite', 'mvp', 'vbs', 'manual'] as const;
export type DpExtraCode = (typeof DP_EXTRA_CODES)[number];

export type DpCode = DpWeeklyCode | DpExtraCode | 'mission' | 'challenger' | 'promotion' | 'use';
export type DpKind = 'grant' | 'correct' | 'use';
export type MissionKey = 'A' | 'B' | 'C';
export type MissionTrack = 'basic' | 'challenger';
export type DpLevel = 1 | 2 | 3 | 4;

/** 현황의 학생 기록에서 [취소]할 수 있는 항목 */
export const DP_CANCELABLE_CODES: DpCode[] = ['goldenbell', 'quiz', 'invite', 'mvp', 'vbs', 'manual', 'use'];

export interface DpRule {
  code: string;
  label: string;
  min_points: number;
  max_points: number;
  sort_order: number;
}

/** DB의 기준표를 읽지 못할 때 쓰는 처음 값 (교육계획서 2-1) */
export const DEFAULT_DP_RULES: DpRule[] = [
  { code: 'attendance', label: '출석', min_points: 2, max_points: 2, sort_order: 1 },
  { code: 'early', label: '10분 전 착석', min_points: 2, max_points: 2, sort_order: 2 },
  { code: 'bible', label: '성경책', min_points: 2, max_points: 2, sort_order: 3 },
  { code: 'note', label: '설교노트', min_points: 2, max_points: 2, sort_order: 4 },
  { code: 'verse', label: '암송', min_points: 3, max_points: 5, sort_order: 5 },
  { code: 'goldenbell', label: '절기 골든벨', min_points: 3, max_points: 5, sort_order: 6 },
  { code: 'quiz', label: '미니퀴즈', min_points: 2, max_points: 2, sort_order: 7 },
  { code: 'invite', label: '열림행사 초청·스태프', min_points: 10, max_points: 10, sort_order: 8 },
  { code: 'mvp', label: '이달의 MVP', min_points: 10, max_points: 10, sort_order: 9 },
  { code: 'vbs', label: '성경학교 완주', min_points: 20, max_points: 30, sort_order: 10 },
  { code: 'mission', label: '분기 미션', min_points: 15, max_points: 25, sort_order: 11 },
  { code: 'challenger', label: '챌린저 트랙', min_points: 5, max_points: 5, sort_order: 12 },
  { code: 'promotion', label: '승급', min_points: 30, max_points: 30, sort_order: 13 },
];

export const DP_LEVEL_NAMES: Record<DpLevel, string> = {
  1: '복음의 뿌리 (루키 제자)',
  2: '말씀과 기도의 사람 (워십퍼 제자)',
  3: '사랑과 회복의 공동체 (러버 제자)',
  4: '하나님 나라의 증인 (앰배서더 제자)',
};

export interface DpMission {
  level: DpLevel;
  mission: MissionKey;
  name: string;
  points: number;
}

/** 2027 리틀 디사이플 아카데미 분기 미션 (교육계획서 PART 3) */
export const DP_MISSIONS: DpMission[] = [
  { level: 1, mission: 'A', name: '구원의 지도 그리기', points: 20 },
  { level: 1, mission: 'B', name: '매일 1분 하나님 부르기', points: 15 },
  { level: 1, mission: 'C', name: '십자가·부활 골든벨', points: 15 },
  { level: 2, mission: 'A', name: '어린이 기도 학교 4단계', points: 20 },
  { level: 2, mission: 'B', name: '우리 집 예배자', points: 20 },
  { level: 2, mission: 'C', name: '순종 실천 체크리스트', points: 15 },
  { level: 3, mission: 'A', name: '사랑하기 3단계 캠프 완주', points: 25 },
  { level: 3, mission: 'B', name: '용서와 감사 편지', points: 15 },
  { level: 3, mission: 'C', name: '고·저학년 섬김 파트너', points: 15 },
  { level: 4, mission: 'A', name: '다니엘 기도회 21일 챌린지', points: 20 },
  { level: 4, mission: 'B', name: '추수감사 나눔 & 꼬마 빌립 전도', points: 20 },
  { level: 4, mission: 'C', name: '마라나타 성탄 증인', points: 15 },
];

export function missionPoints(level: number, mission: MissionKey): number {
  return DP_MISSIONS.find((m) => m.level === level && m.mission === mission)?.points ?? 15;
}

/** 1~3월 Lv.1, 4~6월 Lv.2, 7~9월 Lv.3, 10~12월 Lv.4 */
export function levelForDate(date: string): DpLevel {
  const month = Number(date.slice(5, 7));
  return (Math.floor((month - 1) / 3) + 1) as DpLevel;
}

/** 'yyyy-MM-dd' 날짜 계산 (시간대 영향 없음) */
export function shiftDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** 그 날짜이거나 그 전의 가장 가까운 주일 */
export function sundayOnOrBefore(date: string): string {
  return shiftDays(date, -new Date(`${date}T00:00:00Z`).getUTCDay());
}

export function ruleFor(rules: DpRule[], code: string): DpRule | undefined {
  return rules.find((r) => r.code === code) ?? DEFAULT_DP_RULES.find((r) => r.code === code);
}

export function dpLabel(rules: DpRule[], code: string): string {
  if (code === 'manual') return '직접 입력';
  if (code === 'use') return 'DP 시장';
  return ruleFor(rules, code)?.label ?? code;
}

// --- 합계 ---

export interface DpSummary {
  /** 지급 + 정정 (시장 사용은 빼지 않음) */
  accumulated: number;
  /** 전체 합 (DP 시장에서 쓸 수 있는 점수) */
  balance: number;
}

export function summarizeDp(
  rows: { student_id: number; year: number; points: number; kind: DpKind }[],
  year: number,
): Map<number, DpSummary> {
  const map = new Map<number, DpSummary>();
  for (const row of rows) {
    if (row.year !== year) continue;
    const s = map.get(row.student_id) ?? { accumulated: 0, balance: 0 };
    s.balance += row.points;
    if (row.kind !== 'use') s.accumulated += row.points;
    map.set(row.student_id, s);
  }
  return map;
}

// --- 주일 입력 ---

export type WeekValues = Record<DpWeeklyCode, number>;

export interface WeekStudent {
  id: number;
  name: string;
}

export interface WeekRow {
  student: WeekStudent;
  values: WeekValues;
  /** 저장한 적이 없어 출석부로 미리 채운 줄 */
  prefilled: boolean;
}

export interface WeekSaved {
  student_id: number;
  code: DpWeeklyCode;
  /** 그 날 그 항목의 지금 합 */
  points: number;
}

const emptyValues = (): WeekValues => ({ attendance: 0, early: 0, bible: 0, note: 0, verse: 0 });

export function buildWeekGrid(input: {
  students: WeekStudent[];
  saved: WeekSaved[];
  presentIds: Set<number>;
  rules: DpRule[];
}): WeekRow[] {
  return input.students.map((student) => {
    const mine = input.saved.filter((s) => s.student_id === student.id);
    const values = emptyValues();
    if (mine.length > 0) {
      for (const s of mine) values[s.code] = s.points;
      return { student, values, prefilled: false };
    }
    if (input.presentIds.has(student.id)) values.attendance = ruleFor(input.rules, 'attendance')?.min_points ?? 2;
    return { student, values, prefilled: true };
  });
}

export function weekTotal(values: WeekValues): number {
  return DP_WEEKLY_CODES.reduce((sum, code) => sum + values[code], 0);
}

/** 지금 저장된 값과 다른 칸만 "이 칸은 이 점수여야 한다"로 보낸다. */
export function weekEntries(
  rows: Pick<WeekRow, 'student' | 'values'>[],
  saved: WeekSaved[],
): { student_id: number; code: DpWeeklyCode; points: number }[] {
  const entries: { student_id: number; code: DpWeeklyCode; points: number }[] = [];
  for (const row of rows) {
    for (const code of DP_WEEKLY_CODES) {
      const current = saved.find((s) => s.student_id === row.student.id && s.code === code)?.points ?? 0;
      if (row.values[code] !== current) entries.push({ student_id: row.student.id, code, points: row.values[code] });
    }
  }
  return entries;
}

// --- 미션과 승급 ---

export type PromotionStatus = 'not_yet' | 'eligible' | 'promoted';

export function promotionState(
  missions: { student_id: number; level: number; mission: MissionKey }[],
  promotions: { student_id: number; level: number }[],
  studentId: number,
  level: number,
): { done: number; status: PromotionStatus } {
  const done = missions.filter((m) => m.student_id === studentId && m.level === level).length;
  if (promotions.some((p) => p.student_id === studentId && p.level === level)) return { done, status: 'promoted' };
  return { done, status: done >= 2 ? 'eligible' : 'not_yet' };
}

// --- 모둠 대항전 ---

export function teamTotals(
  teams: { id: number; name: string }[],
  members: { student_id: number; group_id: number }[],
  summary: Map<number, DpSummary>,
): { id: number; name: string; total: number; members: number }[] {
  return teams
    .map((team) => {
      const ids = members.filter((m) => m.group_id === team.id).map((m) => m.student_id);
      return { id: team.id, name: team.name, total: ids.reduce((sum, id) => sum + (summary.get(id)?.accumulated ?? 0), 0), members: ids.length };
    })
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'ko'));
}
