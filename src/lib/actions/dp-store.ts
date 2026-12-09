import { DEFAULT_DP_RULES, DP_WEEKLY_CODES, type DpKind, type DpRule } from '@/lib/dp';

/**
 * Supabase 설정이 없을 때만 쓰는 메모리 데이터.
 * DB 함수(p16)와 같은 규칙으로 동작해 개발 화면에서 흐름을 확인할 수 있게 한다.
 */

interface MockTx {
  id: number;
  student_id: number;
  activity_date: string;
  year: number;
  code: string;
  points: number;
  kind: DpKind;
  reason: string;
  ref: string | null;
  corrects_id: number | null;
  created_at: string;
}

export const dpMock = {
  rules: DEFAULT_DP_RULES.map((r) => ({ ...r })) as DpRule[],
  tx: [] as MockTx[],
  missions: [] as { student_id: number; year: number; level: number; mission: 'A' | 'B' | 'C'; track: 'basic' | 'challenger'; completed_on: string }[],
  promotions: [] as { student_id: number; year: number; level: number; promoted_on: string }[],
  nextId: 1,
};

type Result = { data: unknown; error: { code: string; message: string } | null };
const fail = (message: string, code = '23514'): Result => ({ data: null, error: { code, message } });
const ok = (data: unknown): Result => ({ data, error: null });

function add(tx: Omit<MockTx, 'id' | 'year' | 'created_at' | 'ref' | 'corrects_id'> & Partial<Pick<MockTx, 'ref' | 'corrects_id'>>) {
  dpMock.tx.push({ ref: null, corrects_id: null, ...tx, id: dpMock.nextId++, year: Number(tx.activity_date.slice(0, 4)), created_at: new Date().toISOString() });
}

function ruleLabel(code: string, points: number): string | Result {
  const rule = dpMock.rules.find((r) => r.code === code);
  if (!rule) return fail(`기준표에 없는 항목입니다: ${code}`);
  if (points < rule.min_points || points > rule.max_points) return fail(`${rule.label} 점수는 ${rule.min_points}~${rule.max_points} 사이여야 합니다.`);
  return rule.label;
}

const net = (filter: (t: MockTx) => boolean) => dpMock.tx.filter(filter).reduce((sum, t) => sum + t.points, 0);

function reverseRef(studentId: number, year: number, ref: string) {
  const codes = [...new Set(dpMock.tx.filter((t) => t.student_id === studentId && t.year === year && t.ref === ref).map((t) => t.code))];
  for (const code of codes) {
    const rows = dpMock.tx.filter((t) => t.student_id === studentId && t.year === year && t.ref === ref && t.code === code);
    const sum = rows.reduce((s, t) => s + t.points, 0);
    if (sum !== 0) add({ student_id: studentId, activity_date: rows[0].activity_date, code, points: -sum, kind: 'correct', reason: `취소: ${rows[0].reason}`, ref });
  }
}

export function dpMockRpc(name: string, a: Record<string, unknown>): Result {
  switch (name) {
    case 'dp_save_week': {
      const date = a.p_date as string;
      let written = 0;
      for (const e of a.p_entries as { student_id: number; code: string; points: number }[]) {
        if (!(DP_WEEKLY_CODES as readonly string[]).includes(e.code)) return fail(`주일 입력 항목이 아닙니다: ${e.code}`);
        const rows = dpMock.tx.filter((t) => t.student_id === e.student_id && t.activity_date === date && t.code === e.code);
        const current = rows.reduce((s, t) => s + t.points, 0);
        if (current === e.points) continue;
        const label = e.points > 0 ? ruleLabel(e.code, e.points) : dpMock.rules.find((r) => r.code === e.code)?.label ?? e.code;
        if (typeof label !== 'string') return label;
        add({ student_id: e.student_id, activity_date: date, code: e.code, points: e.points - current, kind: rows.length ? 'correct' : 'grant', reason: rows.length ? `정정: ${label}` : label });
        written++;
      }
      return ok(written);
    }
    case 'dp_grant': {
      const { p_student_ids: ids, p_date: date, p_code: code, p_points: points } = a as { p_student_ids: number[]; p_date: string; p_code: string; p_points: number };
      const reason = ((a.p_reason as string | null) ?? '').trim();
      let label: string | Result = reason;
      if (code === 'manual') {
        if (points < 1 || points > 100) return fail('직접 입력 점수는 1~100 사이여야 합니다.');
        if (!reason) return fail('직접 입력은 내용을 적어 주세요.');
      } else {
        label = ruleLabel(code, points);
        if (typeof label !== 'string') return label;
        if (reason) label = `${label} (${reason})`;
      }
      let granted = 0;
      for (const id of [...new Set(ids)]) {
        if (code !== 'manual' && net((t) => t.student_id === id && t.activity_date === date && t.code === code) !== 0) continue;
        add({ student_id: id, activity_date: date, code, points, kind: 'grant', reason: label });
        granted++;
      }
      return ok(granted);
    }
    case 'dp_cancel': {
      const t = dpMock.tx.find((x) => x.id === a.p_tx_id);
      if (!t || t.corrects_id || t.kind === 'correct' || !['goldenbell', 'quiz', 'invite', 'mvp', 'vbs', 'manual', 'use'].includes(t.code)) {
        return fail('여기서 취소할 수 있는 기록이 아닙니다.');
      }
      if (dpMock.tx.some((x) => x.corrects_id === t.id)) return fail('이미 취소한 기록입니다.');
      add({ student_id: t.student_id, activity_date: t.activity_date, code: t.code, points: -t.points, kind: t.kind === 'use' ? 'use' : 'correct', reason: `취소: ${t.reason}`, corrects_id: t.id });
      return ok(dpMock.nextId - 1);
    }
    case 'dp_use': {
      const { p_student_id: id, p_date: date, p_points: points } = a as { p_student_id: number; p_date: string; p_points: number };
      const reason = ((a.p_reason as string | null) ?? '').trim();
      if (!points || points < 1) return fail('사용할 점수를 1 이상으로 적어 주세요.');
      if (!reason) return fail('무엇에 썼는지 적어 주세요.');
      const balance = net((t) => t.student_id === id && t.year === Number(date.slice(0, 4)));
      if (points > balance) return fail(`잔액이 부족합니다. (잔액 ${balance} DP)`);
      add({ student_id: id, activity_date: date, code: 'use', points: -points, kind: 'use', reason });
      return ok(balance - points);
    }
    case 'dp_complete_mission': {
      const { p_student_id: id, p_year: year, p_level: level, p_mission: mission, p_track: track, p_points: points, p_date: date } = a as {
        p_student_id: number; p_year: number; p_level: number; p_mission: 'A' | 'B' | 'C'; p_track: 'basic' | 'challenger'; p_points: number; p_date: string;
      };
      const label = ruleLabel('mission', points);
      if (typeof label !== 'string') return label;
      if (dpMock.missions.some((m) => m.student_id === id && m.year === year && m.level === level && m.mission === mission)) return fail('이미 완료한 미션입니다.', '23505');
      const name = `Lv.${level} 미션 ${mission}`;
      const ref = `mission:${level}:${mission}`;
      dpMock.missions.push({ student_id: id, year, level, mission, track, completed_on: date });
      add({ student_id: id, activity_date: date, code: 'mission', points, kind: 'grant', reason: name, ref });
      if (track === 'challenger') {
        add({ student_id: id, activity_date: date, code: 'challenger', points: dpMock.rules.find((r) => r.code === 'challenger')?.min_points ?? 5, kind: 'grant', reason: `${name} 챌린저`, ref });
      }
      return ok(null);
    }
    case 'dp_cancel_mission': {
      const { p_student_id: id, p_year: year, p_level: level, p_mission: mission } = a as { p_student_id: number; p_year: number; p_level: number; p_mission: string };
      if (dpMock.promotions.some((p) => p.student_id === id && p.year === year && p.level === level)) return fail('이 레벨은 이미 승급했습니다. 승급을 먼저 취소해 주세요.');
      const index = dpMock.missions.findIndex((m) => m.student_id === id && m.year === year && m.level === level && m.mission === mission);
      if (index < 0) return fail('완료 기록이 없습니다.', 'P0002');
      dpMock.missions.splice(index, 1);
      reverseRef(id, year, `mission:${level}:${mission}`);
      return ok(null);
    }
    case 'dp_promote': {
      const { p_student_id: id, p_year: year, p_level: level, p_date: date } = a as { p_student_id: number; p_year: number; p_level: number; p_date: string };
      if (dpMock.missions.filter((m) => m.student_id === id && m.year === year && m.level === level).length < 2) return fail('미션을 2개 이상 완료해야 승급할 수 있습니다.');
      if (dpMock.promotions.some((p) => p.student_id === id && p.year === year && p.level === level)) return fail('이미 승급했습니다.', '23505');
      dpMock.promotions.push({ student_id: id, year, level, promoted_on: date });
      add({ student_id: id, activity_date: date, code: 'promotion', points: dpMock.rules.find((r) => r.code === 'promotion')?.min_points ?? 30, kind: 'grant', reason: `Lv.${level} 승급`, ref: `promotion:${level}` });
      return ok(null);
    }
    case 'dp_cancel_promotion': {
      const { p_student_id: id, p_year: year, p_level: level } = a as { p_student_id: number; p_year: number; p_level: number };
      const index = dpMock.promotions.findIndex((p) => p.student_id === id && p.year === year && p.level === level);
      if (index < 0) return fail('승급 기록이 없습니다.', 'P0002');
      dpMock.promotions.splice(index, 1);
      reverseRef(id, year, `promotion:${level}`);
      return ok(null);
    }
    case 'dp_summary': {
      const year = a.p_year as number;
      const ids = [...new Set(dpMock.tx.filter((t) => t.year === year).map((t) => t.student_id))];
      return ok(ids.map((id) => ({
        student_id: id,
        accumulated: net((t) => t.student_id === id && t.year === year && t.kind !== 'use'),
        balance: net((t) => t.student_id === id && t.year === year),
      })));
    }
    default:
      return fail(`알 수 없는 함수: ${name}`);
  }
}
