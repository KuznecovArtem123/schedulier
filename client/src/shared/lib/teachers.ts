import type { Teacher, TeacherDiscipline } from '@/shared/api/types';

export interface TeacherChoice {
  teachers: Teacher[];
  /** У дисциплины нет закреплённых преподавателей — показаны все. */
  fallback: boolean;
}

/** Активные преподаватели, ведущие дисциплину; keepId остаётся в списке, даже если не подходит. */
export function teachersForDiscipline(
  teachers: Teacher[],
  links: TeacherDiscipline[],
  disciplineId: number | null,
  keepId?: number | null,
): TeacherChoice {
  const active = teachers.filter((t) => t.is_active || t.id === keepId);
  if (disciplineId == null) return { teachers: active, fallback: false };
  const linked = new Set(links.filter((l) => l.discipline_id === disciplineId).map((l) => l.teacher_id));
  if (linked.size === 0) return { teachers: active, fallback: true };
  return { teachers: active.filter((t) => linked.has(t.id) || t.id === keepId), fallback: false };
}

export const FALLBACK_HINT = 'За дисциплиной никто не закреплён, показаны все преподаватели';
