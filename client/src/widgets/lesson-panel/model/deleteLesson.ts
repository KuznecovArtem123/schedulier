import { resource, scheduleApi } from '@/shared/api/resource';

/** Сначала снимает преподавателей: занятие с назначениями сервер удалить не даст. */
export async function deleteLesson(lessonId: number) {
  const links = await scheduleApi.lessonTeachers(lessonId);
  await Promise.all(links.map((l) => resource.remove('/schedule/lesson-teachers', l.id)));
  await resource.remove('/schedule/lessons', lessonId);
}
