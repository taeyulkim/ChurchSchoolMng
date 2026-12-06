'use client';

import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { RosterTeacher } from '@/lib/actions/roster-data';
import { GROUP_KIND_LABEL, type ClassGroup, type GroupKind, type GroupTeacher } from '@/lib/roster';

interface ClassGroupDialogProps {
  /** null이면 새로 추가 */
  group: ClassGroup | null;
  kind: GroupKind;
  department: string;
  teachers: RosterTeacher[];
  onClose: () => void;
  /** 실패하면 오류 문구를, 성공하면 null을 돌려줍니다. */
  onSave: (values: { name: string; teachers: GroupTeacher[] }) => Promise<string | null>;
  onDelete: () => Promise<void>;
}

export function ClassGroupDialog({ group, kind, department, teachers, onClose, onSave, onDelete }: ClassGroupDialogProps) {
  // 이미 맡은 교사가 승인 목록에 없어도(비활성화 등) 저장할 때 사라지지 않게 함께 보여줍니다.
  const linked = (group?.teachers ?? []).filter((t) => t.profile_id);
  const choices = [
    ...teachers.filter((t) => t.department === department),
    ...teachers.filter((t) => t.department !== department),
    ...linked
      .filter((t) => !teachers.some((known) => known.id === t.profile_id))
      .map((t) => ({ id: t.profile_id as string, name: t.name, department: null })),
  ];

  const [name, setName] = useState(group?.name ?? '');
  const [selected, setSelected] = useState<string[]>(linked.map((t) => t.profile_id as string));
  const [others, setOthers] = useState((group?.teachers ?? []).filter((t) => !t.profile_id).map((t) => t.name).join(', '));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const message = await onSave({
      name,
      teachers: [
        ...choices.filter((t) => selected.includes(t.id)).map((t) => ({ profile_id: t.id, name: t.name })),
        ...others.split(',').map((t) => t.trim()).filter(Boolean).map((t) => ({ profile_id: null, name: t })),
      ],
    });
    setError(message);
    setBusy(false);
  }

  async function handleDelete() {
    if (!confirm(`'${group?.name}'을 삭제할까요? 배정만 지워지고 학생 정보는 그대로입니다.`)) return;
    setBusy(true);
    await onDelete();
    setBusy(false);
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{GROUP_KIND_LABEL[kind]} {group ? '수정' : '추가'}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="group-name">이름</Label>
            <Input id="group-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={30} required autoFocus />
          </div>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">담당 교사</legend>
            <div className="max-h-48 space-y-1 overflow-y-auto rounded-lg border p-2">
              {choices.map((t) => (
                <label key={t.id} className="flex min-h-9 items-center gap-3 px-1 text-sm">
                  <Checkbox
                    checked={selected.includes(t.id)}
                    onCheckedChange={(checked) =>
                      setSelected((prev) => (checked ? [...prev, t.id] : prev.filter((id) => id !== t.id)))
                    }
                  />
                  {t.name}
                  {t.department && t.department !== department && (
                    <span className="text-xs text-muted-foreground">{t.department}</span>
                  )}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="space-y-2">
            <Label htmlFor="group-others">계정이 없는 교사 (쉼표로 구분)</Label>
            <Input id="group-others" value={others} onChange={(e) => setOthers(e.target.value)} />
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            {group && (
              <Button type="button" variant="destructive" className="mr-auto" disabled={busy} onClick={handleDelete}>삭제</Button>
            )}
            <Button type="button" variant="outline" onClick={onClose}>취소</Button>
            <Button type="submit" disabled={busy}>저장</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
