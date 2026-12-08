import type { ApiLesson, TimeSlot } from '@/shared/api/types';

export interface RoomConflict {
  date: string;
  classroomId: number;
  lessons: ApiLesson[];
}

/**
 * Сервер разрешает разным группам занимать одну аудиторию одновременно,
 * поэтому такие пересечения подсвечиваем на клиенте.
 */
export function findRoomConflicts(lessons: ApiLesson[], slots: Map<number, TimeSlot>): RoomConflict[] {
  const result: RoomConflict[] = [];
  const byRoomDay = new Map<string, ApiLesson[]>();
  for (const l of lessons) {
    if (l.classroom_id == null) continue;
    const k = `${l.date}|${l.classroom_id}`;
    byRoomDay.set(k, [...(byRoomDay.get(k) ?? []), l]);
  }

  byRoomDay.forEach((list) => {
    if (list.length < 2) return;
    const seen = new Set<number>();
    for (const a of list) {
      if (seen.has(a.id)) continue;
      const sa = slots.get(a.timeslot_id);
      if (!sa) continue;
      const group = list.filter((b) => {
        const sb = slots.get(b.timeslot_id);
        return sb && sb.start_time < sa.end_time && sb.end_time > sa.start_time;
      });
      // Одна группа в своей аудитории по подгруппам — не конфликт.
      if (new Set(group.map((g) => g.group_id)).size < 2) continue;
      group.forEach((g) => seen.add(g.id));
      result.push({ date: a.date, classroomId: a.classroom_id!, lessons: group });
    }
  });

  return result.sort((x, y) => x.date.localeCompare(y.date));
}
