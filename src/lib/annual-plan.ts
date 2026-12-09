import * as XLSX from 'xlsx';

/**
 * 연간 교육계획 엑셀의 양식, 읽기, 검사, 비교.
 * 브라우저와 서버가 같은 검사 규칙을 쓰도록 순수 함수로만 둡니다.
 * 시각은 모두 한국 시간이며, 실행 환경의 시간대에 영향을 받지 않게 계산합니다.
 */

export const WEEKLY_SHEET = '주별 교육';
export const EVENT_SHEET = '행사';

export const WEEKLY_HEADERS = [
  '날짜', '시작 시각', '종료 시각', '절기/행사', '설교 제목', '본문', '암송 구절', '분기 레벨', '자료 파일', '비고',
] as const;
export const EVENT_HEADERS = ['시작일', '종료일', '시작 시각', '종료 시각', '행사명', '구분', '장소', '비고'] as const;

export const DEFAULT_START = '11:00';
export const DEFAULT_END = '12:30';
const SERMON_TITLE_MAX = 80;
const EVENT_TITLE_MAX = 100;

export type PlanEventType = 'special' | 'meeting' | 'worship';
const EVENT_TYPE_LABELS: Record<PlanEventType, string> = { special: '특별 행사', meeting: '회의', worship: '예배' };
const EVENT_TYPE_ALIASES: Record<string, PlanEventType> = {
  '특별행사': 'special', '행사': 'special', '회의': 'meeting', '예배': 'worship',
};

export interface WeeklyPlanInput {
  /** 엑셀 행 번호(오류 안내용) */
  row?: number;
  plan_date: string;
  start_time: string;
  end_time: string | null;
  season: string | null;
  sermon_title: string;
  scripture: string | null;
  memory_verse: string | null;
  level: string | null;
  material: string | null;
  note: string | null;
}

/** 시작 시각이 없으면 종일, 종료일이 시작일과 같으면 null로 맞춰 둡니다. */
export interface PlanEventInput {
  row?: number;
  start_date: string;
  end_date: string | null;
  start_time: string | null;
  end_time: string | null;
  title: string;
  type: PlanEventType;
  location: string | null;
}

export interface PlanRowError {
  sheet: string;
  /** 엑셀 행 번호. 0이면 파일 전체 */
  row: number;
  message: string;
}

export interface ParsedPlan {
  weekly: WeeklyPlanInput[];
  events: PlanEventInput[];
  errors: PlanRowError[];
}

export interface PlanEventRow {
  title: string;
  event_date: string;
  end_date: string | null;
  type: PlanEventType;
  department: string;
  plan_kind: 'weekly' | 'event';
  plan_key: string;
  location?: string | null;
}

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
const pad = (n: number) => String(n).padStart(2, '0');

function isRealDate(y: number, m: number, d: number): boolean {
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

function weekday(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

/** 엑셀 날짜(일련번호, 날짜 서식, 글자)를 'yyyy-MM-dd'로. 알아볼 수 없으면 undefined */
function readDate(value: unknown, year: number): string | null | undefined {
  if (value === null || value === undefined || String(value).trim() === '') return null;
  let y: number, m: number, d: number;
  if (typeof value === 'number') {
    const code = XLSX.SSF.parse_date_code(Math.floor(value));
    if (!code) return undefined;
    ({ y, m, d } = code);
  } else {
    const text = String(value).trim().replace(/\s+/g, '').replace(/\.$/, '');
    const full = text.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})$/);
    const short = text.match(/^(\d{1,2})[./](\d{1,2})$/);
    if (full) [y, m, d] = [Number(full[1]), Number(full[2]), Number(full[3])];
    else if (short) [y, m, d] = [year, Number(short[1]), Number(short[2])];
    else return undefined;
  }
  return isRealDate(y, m, d) ? `${y}-${pad(m)}-${pad(d)}` : undefined;
}

/** 엑셀 시각(하루의 비율, 글자 '11:00'·'11시 30분')을 'HH:mm'으로 */
function readTime(value: unknown): string | null | undefined {
  if (value === null || value === undefined || String(value).trim() === '') return null;
  let hours: number, minutes: number;
  if (typeof value === 'number') {
    const total = Math.round((value - Math.floor(value)) * 24 * 60) % (24 * 60);
    [hours, minutes] = [Math.floor(total / 60), total % 60];
  } else {
    const text = String(value).trim().replace(/\s+/g, '');
    const colon = text.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
    const korean = text.match(/^(\d{1,2})시(?:(\d{1,2})분)?$/);
    const found = colon ?? korean;
    if (!found) return undefined;
    [hours, minutes] = [Number(found[1]), Number(found[2] ?? 0)];
  }
  return hours < 24 && minutes < 60 ? `${pad(hours)}:${pad(minutes)}` : undefined;
}

function readText(value: unknown): string | null {
  const text = value === null || value === undefined ? '' : String(value).trim();
  return text || null;
}

function readType(value: unknown): PlanEventType | undefined {
  const text = readText(value)?.replace(/\s+/g, '');
  if (!text) return 'special';
  return EVENT_TYPE_ALIASES[text];
}

function inYear(date: string, year: number): string | null {
  return date.startsWith(`${year}-`) ? null : `${year}년 날짜가 아닙니다 (${date})`;
}

export function validateWeekly(plan: WeeklyPlanInput, year: number): string | null {
  if (!plan.plan_date || !/^\d{4}-\d{2}-\d{2}$/.test(plan.plan_date)) return '날짜를 알아볼 수 없습니다';
  const day = weekday(plan.plan_date);
  if (day !== 0) return `날짜가 주일이 아닙니다 (${plan.plan_date} ${WEEKDAYS[day]})`;
  const outside = inYear(plan.plan_date, year);
  if (outside) return outside;
  if (!plan.sermon_title?.trim()) return '설교 제목을 적어 주세요';
  if (plan.sermon_title.length > SERMON_TITLE_MAX) return `설교 제목은 ${SERMON_TITLE_MAX}자 이내로 적어 주세요`;
  if (!/^\d{2}:\d{2}$/.test(plan.start_time)) return '시작 시각을 알아볼 수 없습니다';
  if (plan.end_time !== null && plan.end_time <= plan.start_time) return '종료 시각이 시작 시각보다 빠릅니다';
  return null;
}

export function validateEvent(event: PlanEventInput, year: number): string | null {
  if (!event.start_date || !/^\d{4}-\d{2}-\d{2}$/.test(event.start_date)) return '시작일을 알아볼 수 없습니다';
  const outside = inYear(event.start_date, year);
  if (outside) return outside;
  if (!event.title?.trim()) return '행사명을 적어 주세요';
  if (event.title.length > EVENT_TITLE_MAX) return `행사명은 ${EVENT_TITLE_MAX}자 이내로 적어 주세요`;
  if (!(event.type in EVENT_TYPE_LABELS)) return "구분은 '특별 행사', '회의', '예배' 중 하나로 적어 주세요";
  if (event.end_date && event.end_date < event.start_date) return '종료일이 시작일보다 빠릅니다';
  if (!event.end_date && event.start_time && event.end_time && event.end_time <= event.start_time) {
    return '종료 시각이 시작 시각보다 빠릅니다';
  }
  return null;
}

type SheetRow = Record<string, unknown> & { __rowNum__: number };

function sheetRows(wb: XLSX.WorkBook, name: string): SheetRow[] | null {
  const sheet = wb.Sheets[name];
  if (!sheet) return null;
  return XLSX.utils.sheet_to_json<SheetRow>(sheet, { raw: true, defval: null, blankrows: false })
    .filter((r) => Object.entries(r).some(([k, v]) => k !== '__rowNum__' && readText(v) !== null));
}

/** 같은 키가 두 번 이상 나온 행은 모두 오류로 바꿉니다. */
function rejectDuplicates<T extends { row?: number }>(
  items: T[], keyOf: (item: T) => string, sheet: string, message: (key: string) => string, errors: PlanRowError[]
): T[] {
  const counts = new Map<string, number>();
  items.forEach((item) => counts.set(keyOf(item), (counts.get(keyOf(item)) ?? 0) + 1));
  return items.filter((item) => {
    if ((counts.get(keyOf(item)) ?? 0) < 2) return true;
    errors.push({ sheet, row: item.row ?? 0, message: message(keyOf(item)) });
    return false;
  });
}

export function readPlanWorkbook(wb: XLSX.WorkBook, year: number): ParsedPlan {
  const errors: PlanRowError[] = [];
  const weeklyRows = sheetRows(wb, WEEKLY_SHEET);
  if (!weeklyRows) {
    return {
      weekly: [], events: [],
      errors: [{ sheet: WEEKLY_SHEET, row: 0, message: `'${WEEKLY_SHEET}' 시트를 찾을 수 없습니다. 내려받은 양식을 사용해 주세요.` }],
    };
  }

  const weekly: WeeklyPlanInput[] = [];
  for (const r of weeklyRows) {
    const row = r.__rowNum__ + 1;
    const fail = (message: string) => errors.push({ sheet: WEEKLY_SHEET, row, message });
    const date = readDate(r['날짜'], year);
    const start = readTime(r['시작 시각']);
    const end = readTime(r['종료 시각']);
    if (!date) { fail(date === null ? '날짜를 적어 주세요' : '날짜를 알아볼 수 없습니다'); continue; }
    if (start === undefined || end === undefined) { fail('시각은 11:00처럼 적어 주세요'); continue; }
    const plan: WeeklyPlanInput = {
      row,
      plan_date: date,
      start_time: start ?? DEFAULT_START,
      end_time: end ?? (start ? null : DEFAULT_END),
      season: readText(r['절기/행사']),
      sermon_title: readText(r['설교 제목']) ?? '',
      scripture: readText(r['본문']),
      memory_verse: readText(r['암송 구절']),
      level: readText(r['분기 레벨']),
      material: readText(r['자료 파일']),
      note: readText(r['비고']),
    };
    const problem = validateWeekly(plan, year);
    if (problem) fail(problem);
    else weekly.push(plan);
  }

  const events: PlanEventInput[] = [];
  for (const r of sheetRows(wb, EVENT_SHEET) ?? []) {
    const row = r.__rowNum__ + 1;
    const fail = (message: string) => errors.push({ sheet: EVENT_SHEET, row, message });
    const start = readDate(r['시작일'], year);
    const end = readDate(r['종료일'], year);
    const startTime = readTime(r['시작 시각']);
    const endTime = readTime(r['종료 시각']);
    const type = readType(r['구분']);
    if (!start) { fail(start === null ? '시작일을 적어 주세요' : '시작일을 알아볼 수 없습니다'); continue; }
    if (end === undefined) { fail('종료일을 알아볼 수 없습니다'); continue; }
    if (startTime === undefined || endTime === undefined) { fail('시각은 11:00처럼 적어 주세요'); continue; }
    if (!type) { fail("구분은 '특별 행사', '회의', '예배' 중 하나로 적어 주세요"); continue; }
    const event = normalizeEvent({
      row, start_date: start, end_date: end, start_time: startTime, end_time: endTime,
      title: readText(r['행사명']) ?? '', type, location: readText(r['장소']),
    });
    const problem = validateEvent(event, year);
    if (problem) fail(problem);
    else events.push(event);
  }

  const result: ParsedPlan = {
    weekly: rejectDuplicates(weekly, (w) => w.plan_date, WEEKLY_SHEET, (k) => `같은 날짜가 파일에 두 번 있습니다 (${k})`, errors),
    events: rejectDuplicates(events, eventKey, EVENT_SHEET, (k) => `같은 시작일과 행사명이 두 번 있습니다 (${k.replace('|', ' ')})`, errors),
    errors,
  };
  const sheetOrder = (sheet: string) => (sheet === WEEKLY_SHEET ? 0 : 1);
  errors.sort((a, b) => sheetOrder(a.sheet) - sheetOrder(b.sheet) || a.row - b.row);
  return result;
}

function normalizeEvent(event: PlanEventInput): PlanEventInput {
  return {
    ...event,
    end_date: event.end_date === event.start_date ? null : event.end_date,
    start_time: event.start_time === '00:00' ? null : event.start_time,
    end_time: event.end_time === '23:59' ? null : event.end_time,
  };
}

export function eventKey(event: Pick<PlanEventInput, 'start_date' | 'title'>): string {
  return `${event.start_date}|${event.title}`;
}

const kstIso = (date: string, time: string) => `${date}T${time}:00+09:00`;

function kstParts(iso: string): { date: string; time: string } {
  const shifted = new Date(new Date(iso).getTime() + 9 * 60 * 60 * 1000).toISOString();
  return { date: shifted.slice(0, 10), time: shifted.slice(11, 16) };
}

/** 주별 교육의 예배 일정. 장소는 넣지 않아 앱에서 적어 둔 장소가 지워지지 않습니다. */
export function weeklyToEvent(plan: WeeklyPlanInput, department: string): PlanEventRow {
  return {
    title: `주일예배: ${plan.sermon_title}`,
    event_date: kstIso(plan.plan_date, plan.start_time),
    end_date: plan.end_time ? kstIso(plan.plan_date, plan.end_time) : null,
    type: 'worship',
    department,
    plan_kind: 'weekly',
    plan_key: plan.plan_date,
  };
}

export function planEventToRow(event: PlanEventInput, department: string): PlanEventRow & { location: string | null } {
  const hasEnd = event.end_date !== null || event.end_time !== null;
  return {
    title: event.title,
    event_date: kstIso(event.start_date, event.start_time ?? '00:00'),
    end_date: hasEnd ? kstIso(event.end_date ?? event.start_date, event.end_time ?? '23:59') : null,
    type: event.type,
    department,
    plan_kind: 'event',
    plan_key: eventKey(event),
    location: event.location,
  };
}

/** 앱에 저장된 일정을 엑셀 행과 같은 모양으로 되돌립니다(비교용). */
export function eventFromRow(row: { title: string; event_date: string; end_date: string | null; type: string; location?: string | null }): PlanEventInput {
  const start = kstParts(row.event_date);
  const end = row.end_date ? kstParts(row.end_date) : null;
  return normalizeEvent({
    start_date: start.date,
    end_date: end?.date ?? null,
    start_time: start.time,
    end_time: end?.time ?? null,
    title: row.title,
    type: row.type as PlanEventType,
    location: row.location ?? null,
  });
}

export interface PlanFieldChange {
  label: string;
  before: string;
  after: string;
}

export interface PlanPreviewItem {
  kind: 'weekly' | 'event';
  key: string;
  label: string;
  status: 'new' | 'changed' | 'same';
  fields: PlanFieldChange[];
}

export interface PlanPreview {
  items: PlanPreviewItem[];
  missing: { kind: 'weekly' | 'event'; key: string; label: string }[];
  counts: { new: number; changed: number; same: number; missing: number };
}

const WEEKLY_FIELDS: [keyof WeeklyPlanInput, string][] = [
  ['start_time', '시작 시각'], ['end_time', '종료 시각'], ['season', '절기/행사'], ['sermon_title', '설교 제목'],
  ['scripture', '본문'], ['memory_verse', '암송 구절'], ['level', '분기 레벨'], ['material', '자료 파일'], ['note', '비고'],
];
const EVENT_FIELDS: [keyof PlanEventInput, string][] = [
  ['end_date', '종료일'], ['start_time', '시작 시각'], ['end_time', '종료 시각'], ['type', '구분'], ['location', '장소'],
];

const shortDate = (date: string) => `${Number(date.slice(5, 7))}/${date.slice(8)}`;
const shown = (value: unknown, field: string) =>
  value === null || value === undefined || value === ''
    ? '(비어 있음)'
    : field === 'type' ? EVENT_TYPE_LABELS[value as PlanEventType] ?? String(value) : String(value);

function compare<T>(kind: 'weekly' | 'event', key: string, label: string, before: T | undefined, after: T, fields: [keyof T, string][]): PlanPreviewItem {
  if (!before) return { kind, key, label, status: 'new', fields: [] };
  const changed = fields
    .filter(([field]) => (before[field] ?? null) !== (after[field] ?? null))
    .map(([field, name]) => ({ label: name, before: shown(before[field], String(field)), after: shown(after[field], String(field)) }));
  return { kind, key, label, status: changed.length ? 'changed' : 'same', fields: changed };
}

export function diffPlan(
  current: { weekly: WeeklyPlanInput[]; events: PlanEventInput[] },
  parsed: Pick<ParsedPlan, 'weekly' | 'events'>
): PlanPreview {
  const savedWeekly = new Map(current.weekly.map((w) => [w.plan_date, w]));
  const savedEvents = new Map(current.events.map((e) => [eventKey(e), e]));
  const items = [
    ...parsed.weekly.map((w) =>
      compare('weekly', w.plan_date, `${shortDate(w.plan_date)} ${w.sermon_title}`, savedWeekly.get(w.plan_date), w, WEEKLY_FIELDS)),
    ...parsed.events.map((e) =>
      compare('event', eventKey(e), `${shortDate(e.start_date)} ${e.title}`, savedEvents.get(eventKey(e)), e, EVENT_FIELDS)),
  ];
  const inFile = new Set(items.map((i) => `${i.kind}:${i.key}`));
  const missing = [
    ...current.weekly
      .filter((w) => !inFile.has(`weekly:${w.plan_date}`))
      .map((w) => ({ kind: 'weekly' as const, key: w.plan_date, label: `${shortDate(w.plan_date)} ${w.sermon_title}` })),
    ...current.events
      .filter((e) => !inFile.has(`event:${eventKey(e)}`))
      .map((e) => ({ kind: 'event' as const, key: eventKey(e), label: `${shortDate(e.start_date)} ${e.title}` })),
  ];
  const count = (status: PlanPreviewItem['status']) => items.filter((i) => i.status === status).length;
  return { items, missing, counts: { new: count('new'), changed: count('changed'), same: count('same'), missing: missing.length } };
}

/** 내려받는 빈 양식 */
export function buildTemplate(year: number): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const weekly = XLSX.utils.aoa_to_sheet([[...WEEKLY_HEADERS]]);
  weekly['!cols'] = [12, 9, 9, 14, 30, 16, 24, 9, 24, 20].map((wch) => ({ wch }));
  const events = XLSX.utils.aoa_to_sheet([[...EVENT_HEADERS]]);
  events['!cols'] = [12, 12, 9, 9, 24, 10, 12, 20].map((wch) => ({ wch }));
  const guide = XLSX.utils.aoa_to_sheet([
    [`${year}년 연간 교육계획 작성 안내`],
    [],
    ['※ 일정은 로그인하지 않아도 보입니다. 사람 이름(설교자, 교사, 학생)을 적지 마세요.'],
    ['예배위원과 반 편성은 앱의 예배위원·반 편성 메뉴에서 따로 입력합니다.'],
    [],
    ['[주별 교육] 주일마다 한 줄. 날짜와 설교 제목은 꼭 적어 주세요.'],
    [`날짜는 ${year}-01-03처럼 적습니다. 시각을 비우면 ${DEFAULT_START}~${DEFAULT_END}로 등록됩니다.`],
    ['자료 파일과 비고는 교사만 보는 주별 계획에만 저장되고 일정에는 나오지 않습니다.'],
    [],
    ['[행사] 시작일과 행사명은 꼭 적어 주세요. 하루짜리 행사는 종료일을 비워도 됩니다.'],
    ["구분은 '특별 행사', '회의', '예배' 중 하나입니다(비우면 특별 행사). 시작 시각을 비우면 종일 일정입니다."],
    ['행사의 비고는 저장되지 않습니다(파일에만 남습니다).'],
    [],
    ['같은 파일을 다시 올리면 날짜(행사는 시작일+행사명)가 같은 항목을 찾아 고칩니다.'],
    ['파일에서 지운 항목은 미리보기에서 체크한 것만 앱에서 지워집니다.'],
  ]);
  guide['!cols'] = [{ wch: 90 }];
  XLSX.utils.book_append_sheet(wb, weekly, WEEKLY_SHEET);
  XLSX.utils.book_append_sheet(wb, events, EVENT_SHEET);
  XLSX.utils.book_append_sheet(wb, guide, '안내');
  return wb;
}
