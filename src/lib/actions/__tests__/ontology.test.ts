import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getOntologyPreview, setTeacherGender, downloadOntologyExport } from '../ontology';

const isMasterAdmin = vi.fn();
const fromTables: Record<string, unknown[]> = {};
const updateCalls: { table: string; values: unknown; id: unknown }[] = [];
let updateResult: { data: unknown; error: unknown } = { data: { id: 'u1', gender: 'female' }, error: null };

vi.mock('../user', () => ({ isMasterAdmin: () => isMasterAdmin() }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(() =>
    Promise.resolve({
      from: (table: string) => {
        const builder: Record<string, unknown> = {};
        builder.select = () => builder;
        builder.order = () => builder;
        builder.eq = (_col: string, id: unknown) => {
          (builder as { _id?: unknown })._id = id;
          return builder;
        };
        builder.range = () => Promise.resolve({ data: fromTables[table] ?? [], error: null });
        builder.update = (values: unknown) => {
          const upd: Record<string, unknown> = {};
          upd.eq = (_c: string, id: unknown) => {
            updateCalls.push({ table, values, id });
            return upd;
          };
          upd.select = () => upd;
          upd.single = () => Promise.resolve(updateResult);
          return upd;
        };
        return builder;
      },
    })
  ),
}));

const student = (id: number, extra: Record<string, unknown> = {}) => ({
  id, name: `학생${id}`, gender: 'male', department: '어린이부', birth_date: '2018-04-20', grade: '초3',
  parent_name: null, parent_contact: null, is_active: true, created_at: '2026-03-01T01:00:00Z', ...extra,
});
const teacher = (id: string, gender: string | null) => ({
  id, name: `교사${id}`, department: '어린이부', birth_date: '1988-05-18', created_at: '2026-01-05T00:00:00Z', gender,
});

describe('온톨로지 내보내기 서버 동작', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://localhost:54321';
    isMasterAdmin.mockResolvedValue(true);
    updateCalls.length = 0;
    updateResult = { data: { id: 'u1', gender: 'female' }, error: null };
    fromTables.students = [student(1), student(2, { is_active: false })];
    fromTables.profiles = [teacher('u1', 'female'), teacher('u2', null)];
  });

  it('OA-01: 마스터 관리자가 아니면 세 동작 모두 거부하고 DB를 읽거나 바꾸지 않는다', async () => {
    isMasterAdmin.mockResolvedValue(false);

    const preview = await getOntologyPreview(2026, 'N');
    const gender = await setTeacherGender('u1', 'male');
    const download = await downloadOntologyExport(2026, 'N');

    [preview, gender, download].forEach((r) => {
      expect(r.success).toBe(false);
      expect(r.error).toContain('마스터 관리자');
    });
    expect(updateCalls).toHaveLength(0);
  });

  it('OA-02: 미리보기는 개수, 교사 성별 선택 현황, 점검 목록을 돌려주고 파일 내용은 담지 않는다', async () => {
    const res = await getOntologyPreview(2026, 'N');

    expect(res.success).toBe(true);
    const data = res.data!;
    expect(data.counts).toMatchObject({ students: 1, teachers: 2, excludedInactive: 1 });
    expect(data.teachers).toEqual([
      expect.objectContaining({ id: 'u1', gender: 'female' }),
      expect.objectContaining({ id: 'u2', gender: null }),
    ]);
    expect(data.teachersMissingGender).toBe(1);
    expect(data.issues.map((i) => i.code)).toContain('TEACHER_GENDER_MISSING');
    expect(JSON.stringify(data.issues)).not.toContain('학생1'); // 점검 목록에는 이름이 없다
    expect(data).not.toHaveProperty('files');
  });

  it('OA-03: 잘못된 회기·동의 값은 거부한다', async () => {
    expect((await getOntologyPreview(26, 'N')).success).toBe(false);
    expect((await getOntologyPreview(2026, 'X' as never)).success).toBe(false);
    expect((await downloadOntologyExport(2026, 'maybe' as never)).success).toBe(false);
  });

  it('OA-04: 교사 성별이 비어 있으면 내려받기 파일을 만들지 않는다', async () => {
    const res = await downloadOntologyExport(2026, 'N');
    expect(res.success).toBe(false);
    expect(res.error).toContain('1명');
  });

  it('OA-05: 교사 성별이 모두 있으면 CSV 6개를 돌려주고, 동의 값이 파일에 반영된다', async () => {
    fromTables.profiles = [teacher('u1', 'female'), teacher('u2', 'male')];

    const res = await downloadOntologyExport(2026, 'Y');

    expect(res.success).toBe(true);
    const files = res.data!.files;
    expect(files.map((f) => f.name)).toEqual([
      '01_members.csv', '02_org_roles.csv', '03_church_school.csv', '04_sok_groups.csv', '05_budgets.csv', '_점검목록.txt',
    ]);
    const members = files[0].content.replace('﻿', '').split('\r\n');
    expect(members).toHaveLength(1 + 3 + 1); // 제목 + 교사 2 + 학생 1 + 끝 줄바꿈
    expect(members.slice(1, 4).every((line) => line.includes(',Y,'))).toBe(true);
    expect(files[2].content).toContain('CLS_ELEM_E3');
  });

  it('OA-06: 교사 성별 저장은 남/여만 받고, 해당 교사 한 명만 바꾼다', async () => {
    const ok = await setTeacherGender('u1', 'female');
    expect(ok.success).toBe(true);
    expect(updateCalls).toEqual([{ table: 'profiles', values: { gender: 'female' }, id: 'u1' }]);

    const bad = await setTeacherGender('u1', 'robot' as never);
    expect(bad.success).toBe(false);
    expect(updateCalls).toHaveLength(1);
  });

  it('OA-07: 저장이 실패하면(마스터가 아니라는 DB 거부 등) 오류를 돌려준다', async () => {
    updateResult = { data: null, error: { message: '승인 상태/권한/역할/성별 변경은 마스터 관리자만 가능합니다.' } };
    const res = await setTeacherGender('u1', 'male');
    expect(res.success).toBe(false);
  });
});
