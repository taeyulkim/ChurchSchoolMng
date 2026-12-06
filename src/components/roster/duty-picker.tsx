'use client';

import { useState } from 'react';
import { selectClass } from '@/components/roster/shared';
import { Input } from '@/components/ui/input';
import type { DutyValue } from '@/lib/worship-duty';

export interface DutyOption {
  id: string | number;
  name: string;
  label: string;
}

interface DutyPickerProps {
  label: string;
  value: DutyValue | undefined;
  /** 먼저 보여줄 목록 */
  source: 'teacher' | 'student';
  teachers: DutyOption[];
  students: DutyOption[];
  disabled?: boolean;
  onChange: (value: DutyValue | null) => void;
}

/** 교사나 학생을 고르거나, 목록에 없는 사람의 이름을 직접 적습니다. */
export function DutyPicker({ label, value, source, teachers, students, disabled, onChange }: DutyPickerProps) {
  const [typing, setTyping] = useState(false);

  let selected = typing ? 'custom' : '';
  if (value?.profile_id) selected = `t:${value.profile_id}`;
  else if (value?.student_id) selected = `s:${value.student_id}`;
  else if (value) selected = 'custom';

  const groups = [
    { prefix: 't', title: '교사', options: teachers },
    { prefix: 's', title: '학생', options: students },
  ];
  if (source === 'student') groups.reverse();
  const isListed = groups.some((g) => g.options.some((o) => `${g.prefix}:${o.id}` === selected));

  function handleSelect(next: string) {
    setTyping(next === 'custom');
    const teacher = teachers.find((t) => `t:${t.id}` === next);
    const student = students.find((s) => `s:${s.id}` === next);
    if (teacher) onChange({ profile_id: String(teacher.id), student_id: null, name: teacher.name });
    else if (student) onChange({ profile_id: null, student_id: Number(student.id), name: student.name });
    else onChange(null);
  }

  return (
    <div className="min-w-0 flex-1 space-y-1">
      <select aria-label={label} className={selectClass} value={selected} disabled={disabled} onChange={(e) => handleSelect(e.target.value)}>
        <option value="">-</option>
        {value && selected !== 'custom' && !isListed && <option value={selected}>{value.name}</option>}
        {groups.map((g) => (
          <optgroup key={g.prefix} label={g.title}>
            {g.options.map((o) => <option key={o.id} value={`${g.prefix}:${o.id}`}>{o.label}</option>)}
          </optgroup>
        ))}
        <option value="custom">직접 입력</option>
      </select>
      {selected === 'custom' && (
        <Input
          aria-label={`${label} 이름`}
          className="h-10 md:h-9"
          placeholder="이름"
          maxLength={30}
          value={value?.name ?? ''}
          disabled={disabled}
          onChange={(e) => {
            setTyping(true);
            const name = e.target.value;
            onChange(name.trim() ? { profile_id: null, student_id: null, name } : null);
          }}
        />
      )}
    </div>
  );
}
