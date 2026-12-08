import { errorMessage } from '@/shared/api/http';
import { resource } from '@/shared/api/resource';
import type { ApiLesson, ApiLessonType, LessonTeacherDisplay } from '@/shared/api/types';
import { deleteLesson } from '@/widgets/lesson-panel';

export interface ClipLesson {
  dayOffset: number;
  timeslot_id: number;
  discipline_id: number | null;
  lesson_type: ApiLessonType;
  classroom_id: number | null;
  subgroup: number | null;
  display_name: string | null;
  teachers: { teacher_id: number; teacher_role_id: number | null }[];
}

export interface WeekClipboard {
  label: string;
  dayCount: number;
  lessons: ClipLesson[];
}

export interface OpResult {
  done: number;
  failed: string[];
}

export function buildClipboard(
  label: string,
  sourceDates: string[],
  lessons: ApiLesson[],
  teachers: Record<number, LessonTeacherDisplay[]>,
): WeekClipboard {
  const first = sourceDates[0];
  const offset = (d: string) => Math.round((new Date(`${d}T00:00:00`).getTime() - new Date(`${first}T00:00:00`).getTime()) / 86400000);
  return {
    label,
    dayCount: offset(sourceDates[sourceDates.length - 1]) + 1,
    lessons: lessons
      .filter((l) => sourceDates.includes(l.date))
      .map((l) => ({
        dayOffset: offset(l.date),
        timeslot_id: l.timeslot_id,
        discipline_id: l.discipline_id,
        lesson_type: l.lesson_type,
        classroom_id: l.classroom_id,
        subgroup: l.subgroup,
        display_name: l.display_name,
        teachers: (teachers[l.id] ?? []).map((t) => ({ teacher_id: t.teacher_id, teacher_role_id: t.teacher_role_id })),
      })),
  };
}

async function createWithTeachers(
  lesson: Omit<ApiLesson, 'id'>,
  teachers: { teacher_id: number; teacher_role_id: number | null }[],
): Promise<ApiLesson> {
  const created = await resource.create<ApiLesson>('/schedule/lessons', lesson);
  for (const t of teachers) {
    await resource.create('/schedule/lesson-teachers', { lesson_id: created.id, ...t });
  }
  return created;
}

/**
 * Вставляет занятия из буфера в группу, начиная с даты targetStart.
 * replace: сначала освобождает клетки, в которые что-то вставляется.
 */
export async function pasteClipboard(
  clip: WeekClipboard,
  groupId: number,
  targetDates: string[], // targetDates[i] — дата для dayOffset = i
  existing: ApiLesson[], // занятия группы на эти даты
  mode: 'replace' | 'only-empty',
): Promise<OpResult & { skipped: number }> {
  const result = { done: 0, failed: [] as string[], skipped: 0 };
  const items = clip.lessons.filter((l) => l.dayOffset < targetDates.length);

  if (mode === 'replace') {
    const targetCells = new Set(items.map((l) => `${targetDates[l.dayOffset]}|${l.timeslot_id}`));
    const toRemove = existing.filter((l) => targetCells.has(`${l.date}|${l.timeslot_id}`));
    for (const l of toRemove) {
      try {
        await deleteLesson(l.id);
      } catch (e) {
        result.failed.push(errorMessage(e));
      }
    }
  }

  const occupied = new Set(mode === 'only-empty' ? existing.map((l) => `${l.date}|${l.timeslot_id}`) : []);
  for (const item of items) {
    const date = targetDates[item.dayOffset];
    if (occupied.has(`${date}|${item.timeslot_id}`)) {
      result.skipped++;
      continue;
    }
    try {
      await createWithTeachers(
        {
          group_id: groupId,
          date,
          timeslot_id: item.timeslot_id,
          discipline_id: item.discipline_id,
          lesson_type: item.lesson_type,
          classroom_id: item.classroom_id,
          subgroup: item.subgroup,
          display_name: item.display_name,
        },
        item.teachers,
      );
      result.done++;
    } catch (e) {
      result.failed.push(errorMessage(e));
    }
  }
  return result;
}

export async function clearLessons(lessons: ApiLesson[]): Promise<OpResult> {
  const result: OpResult = { done: 0, failed: [] };
  for (const l of lessons) {
    try {
      await deleteLesson(l.id);
      result.done++;
    } catch (e) {
      result.failed.push(errorMessage(e));
    }
  }
  return result;
}

export function moveLesson(lesson: ApiLesson, date: string, timeslotId: number) {
  return resource.update<ApiLesson>('/schedule/lessons', lesson.id, { date, timeslot_id: timeslotId });
}

export function placeFromWorkload(
  item: { discipline_id: number; teacher_id: number; lesson_type: ApiLessonType },
  groupId: number,
  date: string,
  timeslotId: number,
) {
  return createWithTeachers(
    {
      group_id: groupId,
      date,
      timeslot_id: timeslotId,
      discipline_id: item.discipline_id,
      lesson_type: item.lesson_type,
      classroom_id: null,
      subgroup: null,
      display_name: null,
    },
    [{ teacher_id: item.teacher_id, teacher_role_id: null }],
  );
}

/** «Вставлено 12 пар. 2 не вставлены: …» */
export function describeResult(verb: string, r: OpResult & { skipped?: number }): { tone: 'info' | 'error'; text: string } {
  const parts = [`${verb}: ${r.done} ${plural(r.done, 'пара', 'пары', 'пар')}.`];
  if (r.skipped) parts.push(`Пропущено занятых клеток: ${r.skipped}.`);
  if (r.failed.length) {
    const unique = [...new Set(r.failed)];
    parts.push(`Не получилось: ${r.failed.length}. ${unique.slice(0, 2).join(' ')}`);
  }
  return { tone: r.failed.length ? 'error' : 'info', text: parts.join(' ') };
}

export function plural(n: number, one: string, few: string, many: string) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}
