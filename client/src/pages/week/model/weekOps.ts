import { errorMessage } from '@/shared/api/http';
import { resource } from '@/shared/api/resource';
import type { ApiLesson, LessonTeacherDisplay, TimeSlot } from '@/shared/api/types';
import { WEEKDAYS_SHORT, fromIsoDate, weekdayIndex } from '@/shared/lib/date';
import { deleteLesson } from '@/widgets/lesson-panel';

/** Пара — по номеру: в дне, куда вставляют, может действовать другая сетка звонков. */
export interface ClipLesson {
  group_id: number;
  dayOffset: number;
  lesson_number: number;
  discipline_id: number | null;
  lesson_type_id: number;
  workload_id: number | null;
  classroom_id: number | null;
  subgroup: number | null;
  display_name: string | null;
  teachers: { teacher_id: number; teacher_role_id: number | null }[];
}

export interface WeekClipboard {
  label: string;
  dayCount: number;
  groupIds: number[];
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
  slotById: Map<number, TimeSlot>,
): WeekClipboard {
  const first = sourceDates[0];
  const offset = (d: string) => Math.round((new Date(`${d}T00:00:00`).getTime() - new Date(`${first}T00:00:00`).getTime()) / 86400000);
  const copied = lessons.filter((l) => sourceDates.includes(l.date) && slotById.has(l.timeslot_id));
  return {
    label,
    dayCount: offset(sourceDates[sourceDates.length - 1]) + 1,
    groupIds: [...new Set(copied.map((l) => l.group_id))],
    lessons: copied.map((l) => ({
      group_id: l.group_id,
      dayOffset: offset(l.date),
      lesson_number: slotById.get(l.timeslot_id)!.lesson_number,
      discipline_id: l.discipline_id,
      lesson_type_id: l.lesson_type_id,
      workload_id: l.workload_id,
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

interface PasteTarget {
  /** targetDates[i] — дата для dayOffset = i. */
  dates: string[];
  /** Занятия групп, куда вставляют, на эти даты. */
  existing: ApiLesson[];
  mode: 'replace' | 'only-empty';
  slotById: Map<number, TimeSlot>;
  slotAt: (date: string, lessonNumber: number) => TimeSlot | undefined;
  /** В какую группу вставить пары исходной группы; null — пропустить. */
  groupOf: (sourceGroupId: number) => number | null;
}

/**
 * Вставляет занятия из буфера, начиная с первой даты.
 * replace: сначала освобождает клетки, в которые что-то вставляется.
 */
export async function pasteClipboard(clip: WeekClipboard, target: PasteTarget): Promise<OpResult & { skipped: number }> {
  const { dates, existing, mode, slotById, slotAt, groupOf } = target;
  const result = { done: 0, failed: [] as string[], skipped: 0 };
  const items = clip.lessons
    .filter((l) => l.dayOffset < dates.length)
    .map((l) => ({ ...l, group_id: groupOf(l.group_id) }))
    .filter((l): l is ClipLesson => l.group_id != null);
  const cellOf = (groupId: number, date: string, lessonNumber: number | undefined) => `${groupId}|${date}|${lessonNumber}`;
  const lessonCell = (l: ApiLesson) => cellOf(l.group_id, l.date, slotById.get(l.timeslot_id)?.lesson_number);

  if (mode === 'replace') {
    const targetCells = new Set(items.map((l) => cellOf(l.group_id, dates[l.dayOffset], l.lesson_number)));
    for (const l of existing.filter((x) => targetCells.has(lessonCell(x)))) {
      try {
        await deleteLesson(l.id);
      } catch (e) {
        result.failed.push(errorMessage(e));
      }
    }
  }

  const occupied = new Set(mode === 'only-empty' ? existing.map(lessonCell) : []);
  for (const item of items) {
    const date = dates[item.dayOffset];
    if (occupied.has(cellOf(item.group_id, date, item.lesson_number))) {
      result.skipped++;
      continue;
    }
    const slot = slotAt(date, item.lesson_number);
    if (!slot) {
      result.failed.push(`В сетке звонков на ${date} нет ${item.lesson_number} пары.`);
      continue;
    }
    try {
      await createWithTeachers(
        {
          group_id: item.group_id,
          date,
          timeslot_id: slot.id,
          discipline_id: item.discipline_id,
          lesson_type_id: item.lesson_type_id,
          workload_id: item.workload_id,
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
  item: { workload_id: number; discipline_id: number; teacher_id: number; lesson_type_id: number },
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
      lesson_type_id: item.lesson_type_id,
      workload_id: item.workload_id,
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

export const pairs = (n: number) => `${n} ${plural(n, 'пара', 'пары', 'пар')}`;

/** «Пн, Вт, Ср» */
export const dayNames = (dates: string[]) => dates.map((d) => WEEKDAYS_SHORT[weekdayIndex(fromIsoDate(d))]).join(', ');
