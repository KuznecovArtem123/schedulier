import { ApiError } from '../http';
import type {
  ApiLesson,
  CountedLessonType,
  LessonTeacherDisplay,
  Teacher,
  TeacherLesson,
  TeacherRole,
  TimeSlot,
  WithId,
  Workload,
  WorkloadBalance,
} from '../types';
import { createSeed } from './seed';

/**
 * Хранилище в памяти, повторяющее поведение FastAPI-маршрутов в объёме,
 * нужном интерфейсу. Сбрасывается при перезагрузке страницы.
 */
let tables: Record<string, WithId[]> | null = null;

function db(): Record<string, WithId[]> {
  if (!tables) tables = createSeed();
  return tables;
}

function table<T extends WithId>(path: string): T[] {
  const t = db()[path];
  if (!t) throw new ApiError(404, 'Not Found');
  return t as T[];
}

const clone = <T>(value: T): T => structuredClone(value);
const tick = () => new Promise((resolve) => setTimeout(resolve, 120));

// Какие поля ссылаются на какую таблицу — для проверки удаления.
const REFERENCED_AS: Record<string, string> = {
  '/catalog/departments': 'department_id',
  '/catalog/study-forms': 'study_form_id',
  '/catalog/disciplines': 'discipline_id',
  '/catalog/control-forms': 'control_form_id',
  '/catalog/academic-periods': 'academic_period_id',
  '/catalog/specializations': 'specialization_id',
  '/catalog/groups': 'group_id',
  '/catalog/classrooms': 'classroom_id',
  '/catalog/bell-schedules': 'bell_schedule_id',
  '/catalog/timeslots': 'timeslot_id',
  '/teachers/roles': 'default_teacher_role_id',
  '/teachers': 'teacher_id',
  '/schedule/lessons': 'lesson_id',
};

// Поля с ограничением уникальности.
const UNIQUE: Record<string, string[]> = {
  '/catalog/departments': ['abbreviation'],
  '/catalog/study-forms': ['code'],
  '/catalog/control-forms': ['code'],
  '/catalog/specializations': ['code'],
  '/catalog/groups': ['code'],
  '/catalog/classrooms': ['name'],
  '/catalog/bell-schedules': ['name'],
  '/teachers/roles': ['code'],
};

const CONFLICT = 'record conflicts with existing data or references a missing record';

function assertUnique(path: string, record: Record<string, unknown>, excludeId?: number) {
  for (const field of UNIQUE[path] ?? []) {
    const clash = table<WithId & Record<string, unknown>>(path).some(
      (r) => r.id !== excludeId && r[field] === record[field],
    );
    if (clash) throw new ApiError(409, CONFLICT);
  }
}

function slotOf(id: number): TimeSlot {
  const slot = table<TimeSlot>('/catalog/timeslots').find((s) => s.id === id);
  if (!slot) throw new ApiError(404, 'timeslot not found');
  return slot;
}

function overlapping(lesson: Pick<ApiLesson, 'date' | 'timeslot_id'>, excludeId?: number): ApiLesson[] {
  const slot = slotOf(lesson.timeslot_id);
  return table<ApiLesson>('/schedule/lessons').filter((other) => {
    if (other.id === excludeId || other.date !== lesson.date) return false;
    const s = slotOf(other.timeslot_id);
    return s.start_time < slot.end_time && s.end_time > slot.start_time;
  });
}

function validateLesson(lesson: ApiLesson, excludeId?: number) {
  const clash = overlapping(lesson, excludeId).some(
    (other) =>
      other.group_id === lesson.group_id &&
      (lesson.subgroup == null || other.subgroup == null || other.subgroup === lesson.subgroup),
  );
  if (clash) throw new ApiError(409, 'group has an overlapping lesson');
}

function validateTeacher(teacherId: number, lessonId: number) {
  const lesson = table<ApiLesson>('/schedule/lessons').find((l) => l.id === lessonId);
  if (!lesson) throw new ApiError(404, 'lesson not found');
  const busy = overlapping(lesson, lesson.id).some((other) =>
    table<TeacherLesson>('/schedule/lesson-teachers').some(
      (tl) => tl.lesson_id === other.id && tl.teacher_id === teacherId,
    ),
  );
  if (busy) throw new ApiError(409, 'teacher has an overlapping lesson');
}

export const mockDb = {
  async list<T>(path: string): Promise<T[]> {
    await tick();
    return clone(table(path)) as T[];
  },

  async create<T>(path: string, body: object): Promise<T> {
    await tick();
    const rows = table<WithId>(path);
    const record = { ...body, id: Math.max(0, ...rows.map((r) => r.id)) + 1 } as WithId & Record<string, unknown>;
    assertUnique(path, record);
    if (path === '/schedule/lessons') validateLesson(record as unknown as ApiLesson);
    if (path === '/schedule/lesson-teachers') {
      validateTeacher(record.teacher_id as number, record.lesson_id as number);
    }
    rows.push(record);
    return clone(record) as T;
  },

  async update<T>(path: string, id: number, patch: object): Promise<T> {
    await tick();
    const rows = table<WithId>(path);
    const index = rows.findIndex((r) => r.id === id);
    if (index < 0) throw new ApiError(404, 'Not Found');
    const next = { ...rows[index], ...patch, id };
    assertUnique(path, next, id);
    if (path === '/schedule/lessons') validateLesson(next as unknown as ApiLesson, id);
    rows[index] = next;
    return clone(next) as T;
  },

  async remove(path: string, id: number): Promise<void> {
    await tick();
    const rows = table<WithId>(path);
    const field = REFERENCED_AS[path];
    if (field && path !== '/schedule/lessons') {
      const inUse = Object.entries(db()).some(([other, list]) =>
        other !== path && (list as Record<string, unknown>[]).some((r) => r[field] === id),
      );
      if (inUse) throw new ApiError(409, 'record is still referenced by other data');
    }
    if (path === '/schedule/lessons') {
      const links = table<TeacherLesson>('/schedule/lesson-teachers');
      db()['/schedule/lesson-teachers'] = links.filter((l) => l.lesson_id !== id);
    }
    const index = rows.findIndex((r) => r.id === id);
    if (index < 0) throw new ApiError(404, 'Not Found');
    rows.splice(index, 1);
  },

  async daySchedule(date: string, groupId?: number): Promise<ApiLesson[]> {
    await tick();
    const lessons = table<ApiLesson>('/schedule/lessons').filter(
      (l) => l.date === date && (groupId == null || l.group_id === groupId),
    );
    lessons.sort((a, b) => slotOf(a.timeslot_id).start_time.localeCompare(slotOf(b.timeslot_id).start_time) || a.id - b.id);
    return clone(lessons);
  },

  async lessonTeachers(lessonId: number): Promise<LessonTeacherDisplay[]> {
    await tick();
    const teachers = table<Teacher>('/teachers');
    const roles = table<TeacherRole>('/teachers/roles');
    return table<TeacherLesson>('/schedule/lesson-teachers')
      .filter((tl) => tl.lesson_id === lessonId)
      .map((tl) => {
        const t = teachers.find((x) => x.id === tl.teacher_id)!;
        const roleId = tl.teacher_role_id ?? t.default_teacher_role_id;
        const role = roles.find((r) => r.id === roleId);
        return {
          id: tl.id,
          teacher_id: tl.teacher_id,
          lesson_id: tl.lesson_id,
          teacher_role_id: tl.teacher_role_id,
          first_name: t.first_name,
          last_name: t.last_name,
          patronymic: t.patronymic,
          display_name: t.display_name,
          effective_teacher_role_id: roleId,
          teacher_role_name: role?.name ?? null,
          teacher_role_abbreviation: role?.abbreviation ?? null,
        };
      });
  },

  /** Тот же расчёт, что в app/modules/workload/service.py. */
  async balance(workloadId: number): Promise<WorkloadBalance> {
    await tick();
    const w = table<Workload>('/workload').find((x) => x.id === workloadId);
    if (!w) throw new ApiError(404, 'workload not found');
    const period = table<{ id: number; start_date: string; end_date: string }>('/catalog/academic-periods').find(
      (p) => p.id === w.academic_period_id,
    );
    if (!period) throw new ApiError(409, 'workload references a missing period');

    const links = table<TeacherLesson>('/schedule/lesson-teachers');
    const teacherCount = new Map<number, number>();
    links.forEach((l) => teacherCount.set(l.lesson_id, (teacherCount.get(l.lesson_id) ?? 0) + 1));

    const types: [CountedLessonType, keyof Workload][] = [
      ['lecture', 'plan_lectures'],
      ['practice', 'plan_practices'],
      ['lab', 'plan_labs'],
      ['consultation', 'plan_consultations'],
      ['educational_practice', 'plan_educational_practice'],
      ['industrial_practice', 'plan_industrial_practice'],
    ];
    const counted = table<ApiLesson>('/schedule/lessons').filter(
      (l) =>
        teacherCount.get(l.id) === 1 &&
        links.some((tl) => tl.lesson_id === l.id && tl.teacher_id === w.teacher_id) &&
        l.discipline_id === w.discipline_id &&
        l.group_id === w.group_id &&
        l.date >= period.start_date &&
        l.date <= period.end_date,
    );

    const planned = {} as Record<CountedLessonType, number>;
    const completed = {} as Record<CountedLessonType, number>;
    const remaining = {} as Record<CountedLessonType, number>;
    for (const [type, field] of types) {
      planned[type] = Number(w[field]);
      completed[type] = counted.filter((l) => l.lesson_type === type).length * 2;
      remaining[type] = planned[type] - completed[type];
    }
    const plannedTotal = Object.values(planned).reduce((a, b) => a + b, 0);
    const completedTotal = Object.values(completed).reduce((a, b) => a + b, 0);
    return {
      workload_id: w.id,
      planned_hours: planned,
      completed_hours: completed,
      remaining_hours: remaining,
      planned_total: plannedTotal,
      completed_total: completedTotal,
      remaining_total: plannedTotal - completedTotal,
    };
  },
};
