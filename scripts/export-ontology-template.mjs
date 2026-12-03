/**
 * 교회학교 관리 시스템의 학생·교사 데이터를 교회 온톨로지 입력 템플릿(CSV)으로 내보냅니다.
 *
 * 사용법 (프로젝트 폴더에서):
 *   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --env-file=.env.local scripts/export-ontology-template.mjs
 *   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --env-file=.env.local scripts/export-ontology-template.mjs --year 2026 --consent N --out ontology-export/csv
 *
 * 필요한 값: .env.local의 NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
 *   (Supabase → Project Settings → API → service_role 키. 외부에 공개하면 안 되는 비밀 키입니다.)
 *
 * 결과 폴더(기본 ontology-export/csv)에는 학생·교사의 실명과 연락처가 들어갑니다.
 * 이 폴더는 .gitignore에 들어 있어 Git에 올라가지 않습니다. 다른 곳에 복사·전송할 때 주의하세요.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { buildOntologyRows, buildOntologyFiles, reviewText, utf8WithBom } from '../src/lib/ontology-export.ts';

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

function kstYear() {
  return Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Seoul', year: 'numeric' }).format(new Date()));
}

function fail(message) {
  console.error(`\n[중단] ${message}\n`);
  process.exit(1);
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url) fail('.env.local에 NEXT_PUBLIC_SUPABASE_URL이 없습니다.');
if (!serviceKey || serviceKey.startsWith('your-') || serviceKey.length < 100) {
  fail(
    '.env.local의 SUPABASE_SERVICE_ROLE_KEY가 실제 키가 아닙니다.\n' +
      'Supabase → Project Settings → API → service_role 키를 복사해 .env.local에 넣은 뒤 다시 실행하세요.\n' +
      '(이 키는 모든 데이터를 읽고 쓸 수 있는 비밀 키입니다. 채팅·메일·Git에 올리지 마세요.)'
  );
}

const year = Number(arg('year', kstYear()));
const consent = arg('consent', 'N');
const outDir = resolve(arg('out', 'ontology-export/csv'));
if (!Number.isInteger(year) || year < 2000 || year > 2100) fail('--year는 4자리 연도여야 합니다.');
if (consent !== 'Y' && consent !== 'N') fail('--consent는 Y 또는 N이어야 합니다.');

const supabase = createClient(url, serviceKey, { auth: { persistSession: false } });

async function fetchAll(table, columns, build = (q) => q) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build(supabase.from(table).select(columns)).range(from, from + 999);
    if (error) fail(`${table} 조회 실패: ${error.message}`);
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}

const students = await fetchAll(
  'students',
  'id, name, gender, department, birth_date, grade, parent_name, parent_contact, is_active, created_at',
  (q) => q.order('id')
);
const teachers = await fetchAll('profiles', 'id, name, department, birth_date, created_at, status, gender', (q) =>
  q.eq('status', 'approved').order('created_at')
);

const result = buildOntologyRows(students, teachers, { year, consent });

mkdirSync(outDir, { recursive: true });
buildOntologyFiles(result).forEach((f) => writeFileSync(join(outDir, f.name), utf8WithBom(f.content)));

const review = reviewText(result.issues);

const c = result.counts;
console.log(`\n내보내기 완료 → ${outDir}`);
console.log(`  학생 ${c.students}명 (비활성 ${c.excludedInactive}명 제외), 교사 ${c.teachers}명, 조직 ${c.orgs}개, 반 ${c.classes}개, 회기 ${year}`);
console.log(`  개인정보동의: 전원 ${consent}`);
console.log(review ? `\n확인이 필요한 항목:\n${review}\n` : '\n확인이 필요한 항목이 없습니다.\n');
