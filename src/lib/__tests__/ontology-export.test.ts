import { describe, it, expect } from 'vitest';
import {
  buildOntologyRows,
  buildOntologyFiles,
  utf8WithBom,
  reviewText,
  groupIssues,
  normalizeGrade,
  kstDate,
  toCsv,
  MEMBER_HEADERS,
  type StudentInput,
  type TeacherInput,
} from '../ontology-export';

const student = (partial: Partial<StudentInput> & Pick<StudentInput, 'id' | 'name'>): StudentInput => ({
  gender: 'male',
  department: '어린이부',
  birth_date: '2018-04-20',
  grade: '초3',
  parent_name: null,
  parent_contact: null,
  is_active: true,
  created_at: '2026-03-01T01:00:00Z',
  ...partial,
});

const teacher = (partial: Partial<TeacherInput> & Pick<TeacherInput, 'id' | 'name'>): TeacherInput => ({
  department: '어린이부',
  birth_date: '1988-05-18',
  created_at: '2026-01-05T00:00:00Z',
  ...partial,
});

describe('normalizeGrade', () => {
  it('OE-01: 적힌 학년을 온톨로지 허용 학년으로 바꾼다', () => {
    expect(normalizeGrade('초3', '어린이부', null, 2026)).toBe('초3');
    expect(normalizeGrade('초등 3학년', '어린이부', null, 2026)).toBe('초3');
    expect(normalizeGrade('중학교 1학년', '청소년부', null, 2026)).toBe('중1');
    expect(normalizeGrade('고2', '청소년부', null, 2026)).toBe('고2');
    expect(normalizeGrade('유치부', '유치부', null, 2026)).toBe('유치');
  });

  it('OE-02: 학년이 없거나 알아볼 수 없으면 생년월일로 계산한다 (진급 처리와 같은 기준)', () => {
    expect(normalizeGrade(null, '어린이부', '2018-04-20', 2026)).toBe('초2'); // 8세
    expect(normalizeGrade('3학년', '어린이부', '2014-01-01', 2026)).toBe('초6'); // 12세
    expect(normalizeGrade(null, '청소년부', '2013-01-01', 2026)).toBe('중1'); // 13세
    expect(normalizeGrade(null, '청소년부', '2010-01-01', 2026)).toBe('고1'); // 16세
    expect(normalizeGrade(null, '청소년부', '2008-01-01', 2026)).toBe('고3'); // 18세
    expect(normalizeGrade(null, '유치부', null, 2026)).toBe('유치');
  });

  it('OE-03: 허용 범위를 벗어나거나 계산할 수 없으면 null이다', () => {
    expect(normalizeGrade('중5', '청소년부', null, 2026)).toBeNull();
    expect(normalizeGrade(null, '어린이부', null, 2026)).toBeNull();
    expect(normalizeGrade(null, '청소년부', '2000-01-01', 2026)).toBeNull(); // 26세
  });
});

describe('buildOntologyRows', () => {
  it('OE-04: 학생은 성도(미성년)와 교회학교 행으로, 교사는 성도와 조직 직책으로 변환한다', () => {
    const r = buildOntologyRows(
      [student({ id: 7, name: '강하늘', parent_name: '강성실', parent_contact: '010-2345-6789' })],
      [teacher({ id: 'u1', name: '이사랑' })],
      { year: 2026, consent: 'N' }
    );

    const kid = r.members.find((m) => m.person_id === 'S0007')!;
    expect(kid).toMatchObject({ name: '강하늘', gender: '남', is_minor: 'Y', status: '재적', registered_date: '2026-03-01', privacy_consent: 'N' });

    expect(r.churchSchool).toEqual([
      expect.objectContaining({
        ministry_year: 2026,
        department_id: 'DEPT_ELEM',
        department_name: '어린이부',
        department_type: '아동부',
        org_unit_id: 'ORG_ELEM',
        class_id: 'CLS_ELEM_E3',
        class_name: '초등 3학년',
        target_grade: '초3',
        school_grade: '초3',
        student_person_id: 'S0007',
        emergency_note: '보호자: 강성실 010-2345-6789',
      }),
    ]);

    expect(r.orgRoles).toEqual([
      expect.objectContaining({
        org_unit_id: 'ORG_ELEM',
        org_name: '어린이부',
        org_category: '사역부서',
        person_id: 'T001',
        role_code: 'CHURCH_SCHOOL_TEACHER',
        role_title: '어린이부 교사',
        valid_from: '2026-01-01',
        valid_to: '2026-12-31',
      }),
    ]);
  });

  it('OE-05: 비활성 학생은 내보내지 않고 개수만 센다', () => {
    const r = buildOntologyRows(
      [student({ id: 1, name: '가' }), student({ id: 2, name: '나', is_active: false })],
      [],
      { year: 2026, consent: 'N' }
    );
    expect(r.members.map((m) => m.person_id)).toEqual(['S0001']);
    expect(r.counts).toMatchObject({ students: 1, excludedInactive: 1 });
  });

  it('OE-06: 교사 성별은 지어내지 않고 비워 둔 채 점검 목록에 올린다', () => {
    const r = buildOntologyRows([], [teacher({ id: 'u1', name: '이사랑' }), teacher({ id: 'u2', name: '박믿음', gender: 'female' })], {
      year: 2026,
      consent: 'N',
    });
    expect(r.members.map((m) => m.gender)).toEqual(['', '여']);
    const missing = r.issues.filter((i) => i.code === 'TEACHER_GENDER_MISSING');
    expect(missing.map((i) => i.ref)).toEqual(['T001']);
    // 점검 목록에는 이름이 들어가지 않는다
    expect(JSON.stringify(r.issues)).not.toContain('이사랑');
  });

  it('OE-07: 개인정보동의는 확인 전까지 N이고, 알려야 할 항목으로 남긴다. Y로 바꿀 수 있다', () => {
    const base = [student({ id: 1, name: '가' })];
    const no = buildOntologyRows(base, [], { year: 2026, consent: 'N' });
    expect(no.members[0].privacy_consent).toBe('N');
    expect(no.issues.some((i) => i.code === 'CONSENT_NOT_CONFIRMED')).toBe(true);

    const yes = buildOntologyRows(base, [], { year: 2026, consent: 'Y' });
    expect(yes.members[0].privacy_consent).toBe('Y');
    expect(yes.issues.some((i) => i.code === 'CONSENT_NOT_CONFIRMED')).toBe(false);
  });

  it('OE-08: 부서마다 조직 1개를 만들고, 교사가 없는 부서는 담당자 없이 조직만 둔다', () => {
    const r = buildOntologyRows(
      [student({ id: 1, name: '가', department: '유치부', grade: null, birth_date: '2021-01-01' }), student({ id: 2, name: '나', department: '청소년부', grade: '중1' })],
      [teacher({ id: 'u1', name: '이사랑', department: '청소년부' })],
      { year: 2026, consent: 'N' }
    );
    expect(r.orgRoles.map((o) => [o.org_unit_id, o.person_id])).toEqual([
      ['ORG_KINDER', ''],
      ['ORG_YOUTH', 'T001'],
    ]);
    expect(r.churchSchool.map((c) => [c.department_type, c.class_id])).toEqual([
      ['유치부', 'CLS_KINDER_K'],
      ['중고등부', 'CLS_YOUTH_M1'],
    ]);
  });

  it('OE-09: 학년을 알 수 없는 학생은 반을 비워 두고 점검 목록에 올린다', () => {
    const r = buildOntologyRows([student({ id: 5, name: '가', grade: null, birth_date: null })], [], { year: 2026, consent: 'N' });
    expect(r.churchSchool[0]).toMatchObject({ class_id: '', target_grade: '', school_grade: '' });
    expect(r.issues.filter((i) => i.code === 'GRADE_UNKNOWN').map((i) => i.ref)).toEqual(['S0005']);
  });

  it('OE-10: 교사 성별을 알고 있으면 남/여로 넣는다 (미성년 교사는 Y)', () => {
    const r = buildOntologyRows([], [teacher({ id: 'u1', name: '가', gender: 'male' }), teacher({ id: 'u2', name: '나', birth_date: '2010-01-01', created_at: '2026-02-01T00:00:00Z' })], {
      year: 2026,
      consent: 'Y',
    });
    expect(r.members.map((m) => [m.gender, m.is_minor])).toEqual([['남', 'N'], ['', 'Y']]);
  });
});

describe('kstDate / toCsv', () => {
  it('OE-11: 한국 시간 기준 날짜로 바꾼다 (UTC 일요일 23시 = 한국 월요일)', () => {
    expect(kstDate('2026-03-01T01:00:00Z')).toBe('2026-03-01');
    expect(kstDate('2026-03-01T16:00:00Z')).toBe('2026-03-02');
    expect(kstDate(null)).toBe('');
  });

  it('OE-12: 쉼표·따옴표가 들어간 값은 CSV로 안전하게 감싼다', () => {
    const csv = toCsv(MEMBER_HEADERS, [{ person_id: 'S1', name: '홍,길동', address: '서울 "은평구"' }]);
    const [header, line] = csv.split('\r\n');
    expect(header.startsWith('person_id,name,gender')).toBe(true);
    expect(line).toContain('"홍,길동"');
    expect(line).toContain('"서울 ""은평구"""');
    expect(line.split(',').length).toBeGreaterThanOrEqual(MEMBER_HEADERS.length);
  });
});

describe('buildOntologyFiles / reviewText', () => {
  it('OE-13: CSV 5종과 점검 목록을 만들고, 속회·예산은 제목 줄만 둔다 (BOM은 저장할 때 붙이므로 본문에는 없다)', () => {
    const r = buildOntologyRows([student({ id: 1, name: '가' })], [teacher({ id: 'u1', name: '이사랑' })], { year: 2026, consent: 'N' });
    const files = buildOntologyFiles(r);

    expect(files.map((f) => f.name)).toEqual([
      '01_members.csv', '02_org_roles.csv', '03_church_school.csv', '04_sok_groups.csv', '05_budgets.csv', '_점검목록.txt',
    ]);
    expect(files.some((f) => f.content.includes(String.fromCharCode(0xfeff)))).toBe(false);
    expect(files[3].content.trim().split('\r\n')).toHaveLength(1);
    expect(files[4].content.trim().split('\r\n')).toHaveLength(1);
    expect(files[0].content).toContain('S0001');
  });

  it('OE-14: 점검 목록은 종류별로 묶고 이름은 적지 않는다', () => {
    const r = buildOntologyRows([], [teacher({ id: 'u1', name: '이사랑' }), teacher({ id: 'u2', name: '박믿음', created_at: '2026-02-01T00:00:00Z' })], {
      year: 2026,
      consent: 'Y',
    });
    const text = reviewText(r.issues);
    expect(text).toContain('[TEACHER_GENDER_MISSING]');
    expect(text).toContain('대상 2건: T001, T002');
    expect(text).not.toContain('이사랑');
    expect(groupIssues(r.issues)).toHaveLength(1);
  });
});

describe('utf8WithBom', () => {
  it('OE-15: 맨 앞에 BOM 바이트(EF BB BF)를 붙이고, 한글은 UTF-8로 그대로 담는다 (엑셀에서 안 깨지는 조건)', () => {
    const bytes = utf8WithBom('유아부,1');
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(new TextDecoder('utf-8', { ignoreBOM: false }).decode(bytes)).toBe('유아부,1');
    // BOM 뒤는 평범한 UTF-8: '유'의 UTF-8 바이트는 EC 9C A0
    expect([...bytes.slice(3, 6)]).toEqual([0xec, 0x9c, 0xa0]);
  });
});
