'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Loader2, Pencil, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { ClassGroupDialog } from '@/components/roster/class-group-dialog';
import { DepartmentSelect, FloatingBar, LoadFailed } from '@/components/roster/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { assignStudents, deleteClassGroup, getRoster, saveClassGroup, type RosterData } from '@/lib/actions/roster';
import { getKstNow } from '@/lib/date-kst';
import {
  buildRosterBoard, defaultRosterYear, GROUP_KIND_LABEL, isNewFriend,
  type ClassGroup, type GroupKind, type PlacedStudent,
} from '@/lib/roster';
import { cn } from '@/lib/utils';

const KINDS: GroupKind[] = ['class', 'team'];

export default function ClassesPage() {
  const [now] = useState(() => getKstNow());
  const [department, setDepartment] = useState('어린이부');
  const [year, setYear] = useState(() => defaultRosterYear(now));
  const [kind, setKind] = useState<GroupKind>('class');
  const [data, setData] = useState<RosterData | null>(null);
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState<number[]>([]);
  const [editing, setEditing] = useState<ClassGroup | 'new' | null>(null);
  const [busy, setBusy] = useState(false);
  const latestRequest = useRef(0);

  // 부서나 연도를 빠르게 바꿔도 마지막에 고른 화면만 보여줍니다.
  const load = useCallback(async () => {
    const request = ++latestRequest.current;
    const res = await getRoster(department, year).catch(() => null);
    if (request !== latestRequest.current) return;
    setFailed(!res?.success);
    setData(res?.data ?? null);
  }, [department, year]);

  useEffect(() => {
    void load();
  }, [load]);

  function changeScope(change: () => void) {
    change();
    setSelected([]);
    setData(null);
    setFailed(false);
  }

  async function handleAssign(groupId: number | null) {
    setBusy(true);
    const res = await assignStudents(selected, { groupId, year, kind }).catch(() => null);
    if (res?.success) {
      toast.success(`${selected.length}명을 ${groupId === null ? '배정 해제' : '배정'}했습니다.`);
      setSelected([]);
      await load();
    } else {
      toast.error(res?.error ?? '저장하지 못했습니다.');
    }
    setBusy(false);
  }

  const canEdit = data?.canEdit ?? false;
  const kindLabel = GROUP_KIND_LABEL[kind];
  const board = data && buildRosterBoard({ ...data, department, year, currentYear: now.getFullYear(), kind });

  const renderStudents = (students: PlacedStudent[]) => (
    <ul className="space-y-1">
      {students.map((s) => {
        const isSelected = selected.includes(s.id);
        const content = (
          <>
            <span className="font-medium">{s.name}</span>
            <span className="text-xs text-muted-foreground">{s.placement.grade}</span>
            {isNewFriend(s.created_at, now) && <Badge variant="secondary">새친구</Badge>}
            {s.placement.missingBirthDate && <Badge variant="outline">생일 없음</Badge>}
          </>
        );
        const rowClass = 'flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-sm';
        return (
          <li key={s.id}>
            {canEdit ? (
              <button
                type="button"
                aria-label={`${s.name} 선택`}
                aria-pressed={isSelected}
                disabled={busy}
                className={cn(rowClass, 'transition-colors', isSelected ? 'bg-primary/10 text-primary ring-1 ring-primary' : 'hover:bg-muted')}
                onClick={() => setSelected((prev) => (isSelected ? prev.filter((id) => id !== s.id) : [...prev, s.id]))}
              >
                {content}
              </button>
            ) : (
              <div className={rowClass}>{content}</div>
            )}
          </li>
        );
      })}
    </ul>
  );

  return (
    <div className={cn('space-y-6', selected.length > 0 && 'pb-32')}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">반 편성</h1>
          <p className="text-sm text-muted-foreground">
            {canEdit ? '학생을 누르고 아래에서 반을 고르면 배정됩니다.' : '연도별 분반과 모둠 명단입니다.'}
          </p>
        </div>
        {canEdit && (
          <Button size="lg" onClick={() => setEditing('new')}><Plus />{kindLabel} 추가</Button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <DepartmentSelect value={department} onChange={(d) => changeScope(() => setDepartment(d))} />
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon-lg" aria-label="이전 해" onClick={() => changeScope(() => setYear(year - 1))}><ChevronLeft /></Button>
          <span className="w-20 text-center font-semibold">{year}년</span>
          <Button variant="outline" size="icon-lg" aria-label="다음 해" onClick={() => changeScope(() => setYear(year + 1))}><ChevronRight /></Button>
        </div>
        <div className="flex gap-1 rounded-lg bg-muted p-1">
          {KINDS.map((k) => (
            <Button
              key={k}
              variant={k === kind ? 'default' : 'ghost'}
              aria-pressed={k === kind}
              onClick={() => {
                setKind(k);
                setSelected([]);
              }}
            >
              {GROUP_KIND_LABEL[k]}
            </Button>
          ))}
        </div>
      </div>

      {year > now.getFullYear() && (
        <p className="text-sm text-muted-foreground">{year}년 학년은 생년월일로 미리 계산했습니다.</p>
      )}

      {failed ? (
        <LoadFailed onRetry={load} />
      ) : !board ? (
        <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
      ) : (
        <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
          <section aria-label={`배정 안 된 학생 ${board.unassigned.length}명`} className="rounded-xl border border-dashed bg-card p-4 shadow-sm">
            <h2 className="mb-3 font-semibold">배정 안 된 학생 <span className="text-primary">{board.unassigned.length}명</span></h2>
            {board.unassigned.length > 0
              ? renderStudents(board.unassigned)
              : <p className="text-sm text-muted-foreground">배정할 학생이 없습니다.</p>}
          </section>
          {board.groups.map((g) => (
            <section key={g.id} aria-label={`${g.name} ${g.students.length}명`} className="rounded-xl border bg-card p-4 shadow-sm">
              <div className="mb-3 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="break-words font-semibold">{g.name} <span className="text-muted-foreground">{g.students.length}명</span></h2>
                  <p className="text-sm text-muted-foreground">{g.teachers.map((t) => t.name).join(', ') || '담당 교사 없음'}</p>
                </div>
                {canEdit && (
                  <Button variant="ghost" size="icon-lg" aria-label={`${g.name} 수정`} onClick={() => setEditing(g)}><Pencil /></Button>
                )}
              </div>
              {renderStudents(g.students)}
            </section>
          ))}
          {board.groups.length === 0 && (
            <p className="rounded-xl border bg-card p-6 text-sm text-muted-foreground shadow-sm">
              {year}년 {kindLabel} 명단이 아직 없습니다.{canEdit && ` 위의 '${kindLabel} 추가'로 시작하세요.`}
            </p>
          )}
        </div>
      )}

      {board && selected.length > 0 && (
        <FloatingBar>
          <span className="font-semibold">{selected.length}명 선택</span>
          {board.groups.map((g) => (
            <Button key={g.id} size="lg" disabled={busy} aria-label={`${g.name}에 배정`} onClick={() => handleAssign(g.id)}>{g.name}</Button>
          ))}
          {board.groups.some((g) => g.students.some((s) => selected.includes(s.id))) && (
            <Button size="lg" variant="outline" disabled={busy} onClick={() => handleAssign(null)}>배정 해제</Button>
          )}
          <Button size="lg" variant="ghost" disabled={busy} onClick={() => setSelected([])}>취소</Button>
        </FloatingBar>
      )}

      {data && editing && (
        <ClassGroupDialog
          group={editing === 'new' ? null : editing}
          kind={kind}
          department={department}
          teachers={data.teachers}
          onClose={() => setEditing(null)}
          onSave={async (values) => {
            const id = editing === 'new' ? undefined : editing.id;
            const res = await saveClassGroup({ id, department, year, kind, ...values }).catch(() => null);
            if (!res?.success) return res?.error ?? '저장하지 못했습니다.';
            toast.success('저장했습니다.');
            setEditing(null);
            await load();
            return null;
          }}
          onDelete={async () => {
            if (editing === 'new') return;
            const res = await deleteClassGroup(editing.id).catch(() => null);
            if (!res?.success) {
              toast.error(res?.error ?? '삭제하지 못했습니다.');
              return;
            }
            toast.success('삭제했습니다.');
            setEditing(null);
            setSelected([]);
            await load();
          }}
        />
      )}
    </div>
  );
}
