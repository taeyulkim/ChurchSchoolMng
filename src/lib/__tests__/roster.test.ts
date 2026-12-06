import { describe, it, expect } from 'vitest';
import { buildRosterBoard, defaultRosterYear, isNewFriend, placementFor, type ClassGroup, type RosterStudent } from '../roster';

const student = (id: number, extra: Partial<RosterStudent> = {}): RosterStudent => ({
  id, name: `학생${id}`, department: '어린이부', grade: null, birth_date: '2018-04-20',
  is_active: true, created_at: '2026-03-01T01:00:00Z', ...extra,
});
const group = (id: number, extra: Partial<ClassGroup> = {}): ClassGroup => ({
  id, year: 2027, department: '어린이부', kind: 'class', name: `${id}반`, sort_order: id, teachers: [], ...extra,
});
const board = (students: RosterStudent[], extra: Partial<Parameters<typeof buildRosterBoard>[0]> = {}) =>
  buildRosterBoard({ students, groups: [], members: [], department: '어린이부', year: 2027, currentYear: 2026, kind: 'class', ...extra });

describe('반 편성 계산', () => {
  it('RS-01: 12월에는 내년, 그 밖에는 올해를 기본 연도로 쓴다', () => {
    expect(defaultRosterYear(new Date(2026, 11, 7))).toBe(2027);
    expect(defaultRosterYear(new Date(2027, 0, 1))).toBe(2027);
    expect(defaultRosterYear(new Date(2027, 10, 30))).toBe(2027);
  });

  it('RS-02: 내년 명단에는 올라올 유치부가 초1로 들어오고 중학생이 될 학생은 빠진다', () => {
    const result = board([
      student(1, { department: '유치부', birth_date: '2020-05-01' }),
      student(2, { grade: '초6', birth_date: '2014-05-01' }),
      student(3, { grade: '초2', birth_date: '2018-05-01' }),
    ]);
    expect(result.unassigned.map((s) => [s.id, s.placement.grade])).toEqual([[1, '초1'], [3, '초3']]);
    expect(result.unassigned[0].placement.estimated).toBe(true);
  });

  it('RS-03: 올해 명단은 저장된 부서와 학년을 쓰고 3학년과 초3을 같게 읽는다', () => {
    const result = board(
      [student(1, { grade: '3학년' }), student(2, { grade: '초3' }), student(3, { department: '유치부' })],
      { year: 2026 }
    );
    expect(result.unassigned.map((s) => [s.id, s.placement.grade])).toEqual([[1, '초3'], [2, '초3']]);
  });

  it('RS-04: 이미 배정한 학생은 부서가 달라도 반에 남는다', () => {
    const result = board([student(1, { department: '유치부', birth_date: '2020-05-01' })], {
      currentYear: 2027, groups: [group(10)], members: [{ student_id: 1, year: 2027, kind: 'class', group_id: 10 }],
    });
    expect(result.groups[0].students.map((s) => s.id)).toEqual([1]);
    expect(result.unassigned).toEqual([]);
  });

  it('RS-05: 비활성 학생은 반과 미배정 목록에서 모두 빠진다', () => {
    const result = board([student(1, { is_active: false }), student(2, { is_active: false })], {
      groups: [group(10)], members: [{ student_id: 1, year: 2027, kind: 'class', group_id: 10 }],
    });
    expect(result.groups[0].students).toEqual([]);
    expect(result.unassigned).toEqual([]);
  });

  it('RS-06: 생일이 없으면 현재 부서에 두고 표시한다', () => {
    expect(placementFor(student(1, { birth_date: null, grade: '초3' }), 2027, 2026)).toEqual({
      department: '어린이부', grade: null, estimated: false, missingBirthDate: true,
    });
  });

  it('RS-07: 내년에 졸업하는 학생은 명단에 없다', () => {
    expect(placementFor(student(1, { department: '청소년부', birth_date: '2008-01-01' }), 2027, 2026)).toBeNull();
  });

  it('RS-08: 학년순, 같은 학년은 이름순이고 학년을 모르면 맨 뒤다', () => {
    const result = board([
      student(1, { name: '하', birth_date: '2018-01-01' }), student(2, { name: '나', birth_date: null }),
      student(3, { name: '가', birth_date: '2018-01-01' }), student(4, { name: '다', birth_date: '2020-01-01' }),
    ]);
    expect(result.unassigned.map((s) => s.id)).toEqual([4, 3, 1, 2]);
  });

  it('RS-09: 분반을 볼 때 모둠 배정은 영향을 주지 않는다', () => {
    const result = board([student(1)], {
      groups: [group(10), group(20, { kind: 'team' })],
      members: [{ student_id: 1, year: 2027, kind: 'team', group_id: 20 }],
    });
    expect(result.groups.map((g) => g.id)).toEqual([10]);
    expect(result.unassigned.map((s) => s.id)).toEqual([1]);
  });

  it('RS-10: 등록 56일 이내를 새친구로 본다', () => {
    const now = new Date('2026-12-07T00:00:00Z');
    expect(isNewFriend('2026-10-12T00:00:00Z', now)).toBe(true);
    expect(isNewFriend('2026-10-11T00:00:00Z', now)).toBe(false);
    expect(isNewFriend(null, now)).toBe(false);
  });
});
