'use server';

import { revalidatePath } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import type { ClassGroup, GroupKind, GroupMember, GroupTeacher, RosterStudent } from '@/lib/roster';
import { fetchPeople, ROSTER_READ_ONLY, rosterMock, type RosterTeacher } from './roster-data';
import { ActionResponse } from './types';
import { isMasterAdmin } from './user';
import { handleSupabaseError } from './utils';

export interface RosterData {
  students: RosterStudent[];
  teachers: RosterTeacher[];
  groups: ClassGroup[];
  members: GroupMember[];
  canEdit: boolean;
}

const DUPLICATE_NAME = '같은 이름의 반이 있습니다.';

export async function getRoster(department: string, year: number): Promise<ActionResponse<RosterData>> {
  try {
    const canEdit = await isMasterAdmin();
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
      const { students, teachers, members } = rosterMock;
      const groups = rosterMock.groups.filter((g) => g.department === department && g.year === year);
      return { success: true, data: { students, teachers, groups, members, canEdit } };
    }

    const supabase = await createClient();
    const [people, groups, members] = await Promise.all([
      fetchPeople(supabase),
      supabase
        .from('class_groups')
        .select('id, year, department, kind, name, sort_order, teachers')
        .eq('department', department)
        .eq('year', year),
      supabase.from('class_group_members').select('student_id, year, kind, group_id').eq('year', year),
    ]);
    if (groups.error) return handleSupabaseError(groups.error);
    if (members.error) return handleSupabaseError(members.error);

    return {
      success: true,
      data: { ...people, groups: groups.data as ClassGroup[], members: members.data as GroupMember[], canEdit },
    };
  } catch (err) {
    return handleSupabaseError(err);
  }
}

export async function saveClassGroup(input: {
  id?: number;
  department: string;
  year: number;
  kind: GroupKind;
  name: string;
  teachers: GroupTeacher[];
}): Promise<ActionResponse<null>> {
  try {
    if (!(await isMasterAdmin())) return { success: false, error: ROSTER_READ_ONLY };
    const { id, department, year, kind } = input;
    const name = input.name.trim();
    if (!name) return { success: false, error: '반 이름을 입력하세요.' };
    const teachers = input.teachers
      .map((t) => ({ profile_id: t.profile_id, name: t.name.trim() }))
      .filter((t) => t.name);

    if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
      const { groups } = rosterMock;
      const taken = groups.some(
        (g) => g.id !== id && g.department === department && g.year === year && g.kind === kind && g.name === name
      );
      if (taken) return { success: false, error: DUPLICATE_NAME };
      const existing = groups.find((g) => g.id === id);
      if (existing) Object.assign(existing, { name, teachers });
      else groups.push({ id: Date.now(), department, year, kind, name, teachers, sort_order: 0 });
      revalidatePath('/classes');
      return { success: true, data: null };
    }

    const supabase = await createClient();
    // 종류·연도는 배정 기록과 묶여 있어 만든 뒤에는 이름과 교사만 바꿉니다.
    const { error } = id
      ? await supabase.from('class_groups').update({ name, teachers } as never).eq('id', id).select('id').single()
      : await supabase.from('class_groups').insert({ department, year, kind, name, teachers } as never);
    if (error) {
      return error.code === '23505' ? { success: false, error: DUPLICATE_NAME } : handleSupabaseError(error);
    }
    revalidatePath('/classes');
    return { success: true, data: null };
  } catch (err) {
    return handleSupabaseError(err);
  }
}

/** 반을 지우면 배정만 함께 지워지고 학생 정보는 그대로입니다. */
export async function deleteClassGroup(id: number): Promise<ActionResponse<null>> {
  try {
    if (!(await isMasterAdmin())) return { success: false, error: ROSTER_READ_ONLY };
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
      rosterMock.groups = rosterMock.groups.filter((g) => g.id !== id);
      rosterMock.members = rosterMock.members.filter((m) => m.group_id !== id);
    } else {
      const supabase = await createClient();
      const { error } = await supabase.from('class_groups').delete().eq('id', id);
      if (error) return handleSupabaseError(error);
    }
    revalidatePath('/classes');
    return { success: true, data: null };
  } catch (err) {
    return handleSupabaseError(err);
  }
}

/** groupId가 null이면 배정을 해제합니다. */
export async function assignStudents(
  studentIds: number[],
  target: { groupId: number | null; year: number; kind: GroupKind }
): Promise<ActionResponse<null>> {
  try {
    if (!(await isMasterAdmin())) return { success: false, error: ROSTER_READ_ONLY };
    if (studentIds.length === 0) return { success: true, data: null };
    const { groupId, year, kind } = target;
    const rows =
      groupId === null ? [] : studentIds.map((student_id) => ({ student_id, year, kind, group_id: groupId }));

    if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
      rosterMock.members = rosterMock.members
        .filter((m) => !(studentIds.includes(m.student_id) && m.year === year && m.kind === kind))
        .concat(rows);
    } else {
      const supabase = await createClient();
      const { error } =
        groupId === null
          ? await supabase.from('class_group_members').delete().eq('year', year).eq('kind', kind).in('student_id', studentIds)
          : await supabase.from('class_group_members').upsert(rows as never, { onConflict: 'student_id,year,kind' });
      if (error) return handleSupabaseError(error);
    }
    revalidatePath('/classes');
    return { success: true, data: null };
  } catch (err) {
    return handleSupabaseError(err);
  }
}
