import { describe, it, expect } from 'vitest';
import * as XLSX from 'xlsx';
import {
  buildTemplate, diffPlan, EVENT_HEADERS, eventFromRow, eventKey, planEventToRow, readPlanWorkbook,
  validateEvent, validateWeekly, WEEKLY_HEADERS, weeklyToEvent, type PlanEventInput, type WeeklyPlanInput,
} from '../annual-plan';

const book = (weekly: unknown[][], events?: unknown[][]) => {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([[...WEEKLY_HEADERS], ...weekly]), '주별 교육');
  if (events) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([[...EVENT_HEADERS], ...events]), '행사');
  // 실제 파일처럼 한 번 저장했다가 다시 읽습니다.
  return XLSX.read(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }), { type: 'array' });
};
const weekly = (date: string, title: string, extra: Partial<WeeklyPlanInput> = {}): WeeklyPlanInput => ({
  plan_date: date, start_time: '11:00', end_time: '12:30', season: null, sermon_title: title,
  scripture: null, memory_verse: null, level: null, material: null, note: null, ...extra,
});
const planEvent = (start: string, title: string, extra: Partial<PlanEventInput> = {}): PlanEventInput => ({
  start_date: start, end_date: null, start_time: null, end_time: null, title, type: 'special', location: null, ...extra,
});

describe('연간 교육계획 엑셀 읽기', () => {
  it('AP-01: 날짜를 글자·엑셀 날짜·짧은 표기로 적어도 같은 날짜로 읽고, 시각이 비면 11:00~12:30이다', () => {
    const excelDate = 46390; // 2027-01-03의 엑셀 일련번호
    const parsed = readPlanWorkbook(book([
      ['2027-01-03', '', '', '신년', '첫 설교', '창 1:1', '창 1:1 암송', 'Lv.1', '자료.pptx', '메모'],
      [excelDate + 7, 10.5 / 24, '12:30', '', '둘째 설교'],
      ['1/17', '10:30', '', '', '셋째 설교'],
      ['2027.1.24', '', '', '', '넷째 설교'],
    ]), 2027);
    expect(parsed.errors).toEqual([]);
    expect(parsed.weekly.map((w) => [w.plan_date, w.start_time, w.end_time])).toEqual([
      ['2027-01-03', '11:00', '12:30'], ['2027-01-10', '10:30', '12:30'],
      ['2027-01-17', '10:30', null], ['2027-01-24', '11:00', '12:30'],
    ]);
    expect(parsed.weekly[0]).toMatchObject({ season: '신년', scripture: '창 1:1', memory_verse: '창 1:1 암송', level: 'Lv.1', material: '자료.pptx', note: '메모', row: 2 });
  });

  it('AP-02: 주일이 아니거나 다른 해이거나 제목이 없거나 같은 날짜가 두 번이면 행 번호와 함께 알려준다', () => {
    const parsed = readPlanWorkbook(book([
      ['2027-04-12', '', '', '', '월요일 설교'],
      ['2028-01-02', '', '', '', '내년 설교'],
      ['2027-01-03', '', '', '', ''],
      ['2027-01-10', '', '', '', '같은 날 1'],
      ['2027-01-10', '', '', '', '같은 날 2'],
      ['2027-01-17', '13:00', '12:00', '', '시각 거꾸로'],
      ['', '', '', '', ''],
    ]), 2027);
    expect(parsed.weekly).toEqual([]);
    expect(parsed.errors.map((e) => `${e.row}: ${e.message}`)).toEqual([
      '2: 날짜가 주일이 아닙니다 (2027-04-12 월)',
      '3: 2027년 날짜가 아닙니다 (2028-01-02)',
      '4: 설교 제목을 적어 주세요',
      '5: 같은 날짜가 파일에 두 번 있습니다 (2027-01-10)',
      '6: 같은 날짜가 파일에 두 번 있습니다 (2027-01-10)',
      '7: 종료 시각이 시작 시각보다 빠릅니다',
    ]);
    expect(parsed.errors[0].sheet).toBe('주별 교육');
  });

  it('AP-03: 행사 시트를 읽고 구분 이름을 일정 종류로 바꾼다', () => {
    const parsed = readPlanWorkbook(book([], [
      ['2027-02-20', '2027-02-21', '', '', '새봄 성경학교', '특별 행사', '교육관', '비고'],
      ['2027-01-31', '', '13:00', '14:00', '교사회의', '회의'],
      ['2027-03-01', '', '', '', '이상한 구분', '잔치'],
    ]), 2027);
    expect(parsed.events).toEqual([
      { ...planEvent('2027-02-20', '새봄 성경학교', { end_date: '2027-02-21', location: '교육관' }), row: 2 },
      { ...planEvent('2027-01-31', '교사회의', { start_time: '13:00', end_time: '14:00', type: 'meeting' }), row: 3 },
    ]);
    expect(parsed.errors).toEqual([{ sheet: '행사', row: 4, message: "구분은 '특별 행사', '회의', '예배' 중 하나로 적어 주세요" }]);
  });

  it('AP-03b: 두 시트에 오류가 있으면 주별 교육부터 행 순서대로 보여준다', () => {
    const parsed = readPlanWorkbook(book([['2027-01-04', '', '', '', 'x'], ['2027-01-05', '', '', '', 'y']], [['', '', '', '', '행사']]), 2027);
    expect(parsed.errors.map((e) => `${e.sheet} ${e.row}`)).toEqual(['주별 교육 2', '주별 교육 3', '행사 2']);
  });

  it('AP-04: 주별 교육 시트가 없으면 파일 전체를 오류로 알린다', () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['아무거나']]), 'Sheet1');
    expect(readPlanWorkbook(wb, 2027).errors).toEqual([
      { sheet: '주별 교육', row: 0, message: "'주별 교육' 시트를 찾을 수 없습니다. 내려받은 양식을 사용해 주세요." },
    ]);
  });

  it('AP-05: 양식에는 두 시트의 제목 줄과 이름을 적지 말라는 안내가 있다', () => {
    const wb = buildTemplate(2027);
    expect(wb.SheetNames).toEqual(['주별 교육', '행사', '안내']);
    expect(XLSX.utils.sheet_to_json(wb.Sheets['주별 교육'], { header: 1 })[0]).toEqual([...WEEKLY_HEADERS]);
    expect(XLSX.utils.sheet_to_json(wb.Sheets['행사'], { header: 1 })[0]).toEqual([...EVENT_HEADERS]);
    expect(JSON.stringify(XLSX.utils.sheet_to_json(wb.Sheets['안내'], { header: 1 }))).toContain('이름');
  });
});

describe('연간 교육계획 비교와 일정 변환', () => {
  it('AP-06: 새로 등록·바뀜·그대로·파일에 없음을 나누고, 바뀐 항목은 앱 값과 파일 값을 함께 보여준다', () => {
    const preview = diffPlan(
      {
        weekly: [weekly('2027-01-03', '첫 설교'), weekly('2027-01-10', '옛 제목'), weekly('2027-01-17', '빠진 주')],
        events: [planEvent('2027-02-20', '성경학교', { location: '본당' })],
      },
      { weekly: [weekly('2027-01-03', '첫 설교'), weekly('2027-01-10', '새 제목'), weekly('2027-01-24', '새 주')], events: [planEvent('2027-02-20', '성경학교', { location: '교육관' })] }
    );
    expect(preview.counts).toEqual({ new: 1, changed: 2, same: 1, missing: 1 });
    expect(preview.items.find((i) => i.key === '2027-01-10')?.fields).toEqual([{ label: '설교 제목', before: '옛 제목', after: '새 제목' }]);
    expect(preview.items.find((i) => i.kind === 'event')?.fields).toEqual([{ label: '장소', before: '본당', after: '교육관' }]);
    expect(preview.missing).toEqual([{ kind: 'weekly', key: '2027-01-17', label: '1/17 빠진 주' }]);
  });

  it('AP-07: 예배 일정은 한국 시간으로 만들고 자료·비고는 넣지 않는다', () => {
    const row = weeklyToEvent(weekly('2027-01-03', '첫 설교', { material: '자료', note: '메모' }), '어린이부');
    expect(row).toEqual({
      title: '주일예배: 첫 설교', event_date: '2027-01-03T11:00:00+09:00', end_date: '2027-01-03T12:30:00+09:00',
      type: 'worship', department: '어린이부', plan_kind: 'weekly', plan_key: '2027-01-03',
    });
  });

  it('AP-08: 행사를 일정으로 바꿨다가 다시 읽으면 같은 값이다 (종일·여러 날 포함)', () => {
    const cases = [
      planEvent('2027-02-20', '성경학교', { end_date: '2027-02-21', location: '교육관' }),
      planEvent('2027-01-31', '교사회의', { start_time: '13:00', end_time: '14:00', type: 'meeting' }),
      planEvent('2027-12-31', '송구영신'),
    ];
    for (const e of cases) {
      const row = planEventToRow(e, '어린이부');
      expect(row.plan_key).toBe(eventKey(e));
      expect(eventFromRow({ ...row, event_date: new Date(row.event_date).toISOString(), end_date: row.end_date && new Date(row.end_date).toISOString() })).toEqual(e);
    }
  });

  it('AP-09: 서버가 다시 검사할 때도 같은 규칙을 쓴다', () => {
    expect(validateWeekly(weekly('2027-01-04', '월요일'), 2027)).toBe('날짜가 주일이 아닙니다 (2027-01-04 월)');
    expect(validateWeekly(weekly('2027-01-03', 'x'.repeat(81)), 2027)).toBe('설교 제목은 80자 이내로 적어 주세요');
    expect(validateEvent(planEvent('2027-02-21', '거꾸로', { end_date: '2027-02-20' }), 2027)).toBe('종료일이 시작일보다 빠릅니다');
    expect(validateEvent(planEvent('2027-02-21', '정상'), 2027)).toBeNull();
  });
});
