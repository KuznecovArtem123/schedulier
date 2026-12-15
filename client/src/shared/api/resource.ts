import { ApiError, http, httpFile } from './http';
import type { ApiLesson, DaySchedule, WeeklyExportRequest, LessonTeacherDisplay, TeacherLesson, WorkloadBalance } from './types';

const json = (body: unknown) => JSON.stringify(body);
const PAGE = 500; // максимум, который принимает build_crud_router
const DAY_SCHEDULES = '/catalog/day-schedules';

async function listAll<T>(path: string): Promise<T[]> {
  const all: T[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const page = await http<T[]>(`${path}?limit=${PAGE}&offset=${offset}`);
    all.push(...page);
    if (page.length < PAGE) return all;
  }
}

/** CRUD для любого ресурса, собранного через build_crud_router. */
export const resource = {
  list<T>(path: string): Promise<T[]> {
    return listAll<T>(path);
  },
  create<T>(path: string, body: object): Promise<T> {
    return http<T>(path, { method: 'POST', body: json(body) });
  },
  update<T>(path: string, id: number | string, patch: object): Promise<T> {
    return http<T>(`${path}/${id}`, { method: 'PATCH', body: json(patch) });
  },
  remove(path: string, id: number | string): Promise<void> {
    return http<void>(`${path}/${id}`, { method: 'DELETE' });
  },
};

export const scheduleApi = {
  day(date: string, groupId?: number): Promise<ApiLesson[]> {
    const query = groupId == null ? '?limit=500' : `?group_id=${groupId}&limit=500`;
    return http<ApiLesson[]>(`/schedule/day/${date}${query}`);
  },
  lessonTeachers(lessonId: number): Promise<LessonTeacherDisplay[]> {
    return http(`/schedule/lessons/${lessonId}/teachers`);
  },
  teacherAssignments(dateFrom: string, dateTo: string): Promise<TeacherLesson[]> {
    const query = new URLSearchParams({ date_from: dateFrom, date_to: dateTo });
    return http(`/schedule/teacher-assignments?${query}`);
  },
  /** Сетка звонков, назначенная на дату; null — действует основная. */
  async dayBell(date: string): Promise<number | null> {
    try {
      return (await http<DaySchedule>(`${DAY_SCHEDULES}/${date}`)).bell_schedule_id;
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return null;
      throw e;
    }
  },
  /** Назначает дате сетку звонков; null — вернуть основную. */
  async setDayBell(date: string, bellId: number | null, hasOwn: boolean): Promise<void> {
    if (bellId == null) {
      if (hasOwn) await resource.remove(DAY_SCHEDULES, date);
    } else if (hasOwn) {
      await resource.update(DAY_SCHEDULES, date, { bell_schedule_id: bellId });
    } else {
      await resource.create(DAY_SCHEDULES, { date, bell_schedule_id: bellId });
    }
  },
};

export const reportsApi = {
  weeklyScheduleXlsx(body: WeeklyExportRequest) {
    return httpFile('/schedule/export/xlsx', { method: 'POST', body: json(body) }, `schedule_${body.week_start}.xlsx`);
  },
};

export const workloadApi = {
  balance(id: number): Promise<WorkloadBalance> {
    return http(`/workload/${id}/balance`);
  },
};
