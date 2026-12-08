import { getMode } from './connection';
import { http } from './http';
import { mockDb } from './mock/mockDb';
import type { ApiLesson, LessonTeacherDisplay, WorkloadBalance } from './types';

const isDemo = () => getMode() === 'demo';
const json = (body: unknown) => JSON.stringify(body);
const PAGE = 500; // максимум, который принимает build_crud_router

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
    return isDemo() ? mockDb.list<T>(path) : listAll<T>(path);
  },
  create<T>(path: string, body: object): Promise<T> {
    return isDemo() ? mockDb.create<T>(path, body) : http<T>(path, { method: 'POST', body: json(body) });
  },
  update<T>(path: string, id: number, patch: object): Promise<T> {
    return isDemo()
      ? mockDb.update<T>(path, id, patch)
      : http<T>(`${path}/${id}`, { method: 'PATCH', body: json(patch) });
  },
  remove(path: string, id: number): Promise<void> {
    return isDemo() ? mockDb.remove(path, id) : http<void>(`${path}/${id}`, { method: 'DELETE' });
  },
};

export const scheduleApi = {
  day(date: string, groupId?: number): Promise<ApiLesson[]> {
    if (isDemo()) return mockDb.daySchedule(date, groupId);
    const query = groupId == null ? '?limit=500' : `?group_id=${groupId}&limit=500`;
    return http<ApiLesson[]>(`/schedule/day/${date}${query}`);
  },
  lessonTeachers(lessonId: number): Promise<LessonTeacherDisplay[]> {
    return isDemo() ? mockDb.lessonTeachers(lessonId) : http(`/schedule/lessons/${lessonId}/teachers`);
  },
};

export const workloadApi = {
  balance(id: number): Promise<WorkloadBalance> {
    return isDemo() ? mockDb.balance(id) : http(`/workload/${id}/balance`);
  },
};
