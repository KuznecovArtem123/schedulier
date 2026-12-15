import { useEffect, useState } from 'react';
import type { ApiLesson, Classroom, Group, TimeSlot } from '@/shared/api/types';
import { roomTooSmall } from '@/shared/config/labels';

interface ConflictBase {
  key: string;
  date: string;
  lessons: ApiLesson[];
}

export type Conflict =
  | (ConflictBase & { kind: 'room'; classroomId: number })
  | (ConflictBase & { kind: 'seats'; classroomId: number; seats: number; groupSize: number })
  | (ConflictBase & { kind: 'teacher'; teacherId: number });

function roomConflicts(lessons: ApiLesson[], slots: Map<number, TimeSlot>): Conflict[] {
  const result: Conflict[] = [];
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
      const ids = group.map((g) => g.id).sort((x, y) => x - y);
      result.push({ kind: 'room', key: `room:${a.classroom_id}:${ids.join(',')}`, date: a.date, classroomId: a.classroom_id!, lessons: group });
    }
  });
  return result;
}

function seatConflicts(lessons: ApiLesson[], classrooms: Map<number, Classroom>, groups: Map<number, Group>): Conflict[] {
  const result: Conflict[] = [];
  for (const l of lessons) {
    const room = l.classroom_id != null ? classrooms.get(l.classroom_id) : undefined;
    const group = groups.get(l.group_id);
    if (!room || !group || !roomTooSmall(room, group.size, l.subgroup)) continue;
    result.push({
      kind: 'seats',
      key: `seats:${l.id}:${room.id}:${room.seats}:${group.size}`,
      date: l.date,
      classroomId: room.id,
      lessons: [l],
      seats: room.seats,
      groupSize: group.size,
    });
  }
  return result;
}

export function findConflicts(
  lessons: ApiLesson[],
  slots: Map<number, TimeSlot>,
  classrooms: Map<number, Classroom>,
  groups: Map<number, Group>,
  teachersByLesson: Record<number, number[]>,
): Conflict[] {
  const order = (c: Conflict) => `${c.date}|${slots.get(c.lessons[0].timeslot_id)?.start_time ?? ''}`;
  return [
    ...roomConflicts(lessons, slots),
    ...seatConflicts(lessons, classrooms, groups),
    ...teacherConflicts(lessons, slots, teachersByLesson),
  ].sort((x, y) =>
    order(x).localeCompare(order(y)),
  );
}

function teacherConflicts(
  lessons: ApiLesson[],
  slots: Map<number, TimeSlot>,
  teachersByLesson: Record<number, number[]>,
): Conflict[] {
  const byTeacherDay = new Map<string, { teacherId: number; date: string; lessons: ApiLesson[] }>();
  for (const lesson of lessons) {
    for (const teacherId of new Set(teachersByLesson[lesson.id] ?? [])) {
      const key = `${lesson.date}|${teacherId}`;
      const entry = byTeacherDay.get(key) ?? { teacherId, date: lesson.date, lessons: [] };
      entry.lessons.push(lesson);
      byTeacherDay.set(key, entry);
    }
  }

  const result: Conflict[] = [];
  byTeacherDay.forEach(({ teacherId, date, lessons: assigned }) => {
    if (assigned.length < 2) return;
    const seen = new Set<number>();
    for (const lesson of assigned) {
      if (seen.has(lesson.id)) continue;
      const slot = slots.get(lesson.timeslot_id);
      if (!slot) continue;
      const overlapping = assigned.filter((other) => {
        const otherSlot = slots.get(other.timeslot_id);
        return otherSlot && otherSlot.start_time < slot.end_time && otherSlot.end_time > slot.start_time;
      });
      if (overlapping.length < 2) continue;
      overlapping.forEach((other) => seen.add(other.id));
      const ids = overlapping.map((item) => item.id).sort((a, b) => a - b);
      result.push({
        kind: 'teacher',
        key: `teacher:${teacherId}:${ids.join(',')}`,
        date,
        teacherId,
        lessons: overlapping,
      });
    }
  });
  return result;
}

const RESOLVED_KEY = 'week.resolved-conflicts';
const RESOLVED_LIMIT = 1000;

function loadResolved(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(RESOLVED_KEY) ?? '[]');
    return Array.isArray(raw) ? raw.filter((k): k is string => typeof k === 'string') : [];
  } catch {
    return [];
  }
}

export function useResolvedConflicts() {
  const [keys, setKeys] = useState(loadResolved);

  useEffect(() => {
    try {
      localStorage.setItem(RESOLVED_KEY, JSON.stringify(keys.slice(-RESOLVED_LIMIT)));
    } catch {
      // без хранилища отметки живут до перезагрузки
    }
  }, [keys]);

  return {
    resolved: new Set(keys),
    toggle: (key: string) => setKeys((list) => (list.includes(key) ? list.filter((k) => k !== key) : [...list, key])),
  };
}
