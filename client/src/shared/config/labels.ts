import type {
  AcademicPeriod,
  ApiLesson,
  BellSchedule,
  Classroom,
  ControlForm,
  Department,
  Discipline,
  Group,
  LessonType,
  Specialization,
  StudyForm,
  Teacher,
  TeacherRole,
  TimeSlot,
  WithId,
} from '@/shared/api/types';
import { hhmm } from '@/shared/lib/date';
import { plural } from '@/shared/lib/plural';

export function teacherShortName(t: Pick<Teacher, 'last_name' | 'first_name' | 'patronymic' | 'display_name'>): string {
  if (t.display_name) return t.display_name;
  const initials = [t.first_name, t.patronymic].filter(Boolean).map((n) => `${n![0]}.`).join(' ');
  return `${t.last_name} ${initials}`.trim();
}

export function teacherFullName(t: Pick<Teacher, 'last_name' | 'first_name' | 'patronymic'>): string {
  return [t.last_name, t.first_name, t.patronymic].filter(Boolean).join(' ');
}

/** Как подписывать запись справочника в списках и таблицах. */
export const REF_LABEL: Record<string, (row: WithId) => string> = {
  '/catalog/departments': (r) => (r as Department).name,
  '/catalog/study-forms': (r) => (r as StudyForm).name,
  '/catalog/disciplines': (r) => (r as Discipline).name,
  '/catalog/control-forms': (r) => (r as ControlForm).name,
  '/catalog/academic-periods': (r) => (r as AcademicPeriod).name,
  '/catalog/specializations': (r) => `${(r as Specialization).code} ${(r as Specialization).name}`,
  '/catalog/lesson-types': (r) => (r as LessonType).name,
  '/catalog/student-groups': (r) => (r as Group).code,
  '/catalog/classrooms': (r) => (r as Classroom).name,
  '/catalog/bell-schedules': (r) => (r as BellSchedule).name,
  '/catalog/timeslots': (r) => {
    const s = r as TimeSlot;
    return `${s.lesson_number} пара, ${hhmm(s.start_time)}–${hhmm(s.end_time)}`;
  },
  '/teachers/roles': (r) => (r as TeacherRole).name,
  '/teachers': (r) => teacherShortName(r as Teacher),
};

/** Название пары в сетке: подпись, иначе дисциплина. */
export function lessonName(l: ApiLesson, disciplines: Map<number, Discipline>): string {
  return l.display_name || (l.discipline_id != null ? disciplines.get(l.discipline_id)?.name : undefined) || 'Занятие';
}

export function classroomCapacity(c: Pick<Classroom, 'seats' | 'computers'>): string {
  return `${c.seats} ${plural(c.seats, 'место', 'места', 'мест')}, ${c.computers ? `${c.computers} ПК` : 'без ПК'}`;
}

// Размер подгруппы неизвестен — проверяем только пары всей группой.
export function roomTooSmall(c: Pick<Classroom, 'seats'>, groupSize: number | undefined, subgroup: number | null | undefined): boolean {
  return subgroup == null && groupSize != null && c.seats < groupSize;
}

export function refLabel(path: string, row: WithId | undefined): string {
  if (!row) return '—';
  return REF_LABEL[path]?.(row) ?? `#${row.id}`;
}
