import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { errorMessage } from '@/shared/api/http';
import { queryKeys } from '@/shared/api/queryClient';
import { scheduleApi } from '@/shared/api/resource';
import type { ApiLesson, LessonTeacherDisplay } from '@/shared/api/types';

interface WeekData {
  lessons: ApiLesson[];
  teachers: Record<number, LessonTeacherDisplay[]>;
  teachersByLesson: Record<number, number[]>;
  /** Сетка звонков, назначенная на дату; null — действует основная. */
  bells: Record<string, number | null>;
}

const EMPTY: WeekData = { lessons: [], teachers: {}, teachersByLesson: {}, bells: {} };

async function loadWeek(dates: string[], groupIds: number[]): Promise<WeekData> {
  const shown = new Set(groupIds);
  const [perDay, bells, teacherLessons] = await Promise.all([
    Promise.all(dates.map((d) => scheduleApi.day(d))),
    Promise.all(dates.map((d) => scheduleApi.dayBell(d))),
    scheduleApi.teacherAssignments(dates[0], dates[dates.length - 1]),
  ]);
  const lessons = perDay.flat();
  const own = lessons.filter((l) => shown.has(l.group_id));
  const lists = await Promise.all(own.map((l) => scheduleApi.lessonTeachers(l.id)));
  const lessonIds = new Set(lessons.map((lesson) => lesson.id));
  const teachersByLesson: Record<number, number[]> = {};
  for (const assignment of teacherLessons) {
    if (!lessonIds.has(assignment.lesson_id)) continue;
    (teachersByLesson[assignment.lesson_id] ??= []).push(assignment.teacher_id);
  }
  return {
    lessons,
    teachers: Object.fromEntries(own.map((l, i) => [l.id, lists[i]])),
    teachersByLesson,
    bells: Object.fromEntries(dates.map((d, i) => [d, bells[i]])),
  };
}

/**
 * Занятия всех групп за неделю (нужны для проверки аудиторий),
 * преподаватели занятий недели и сетки звонков по датам.
 * Перезагрузка — через useInvalidateSchedule.
 */
export function useWeekData(dates: string[], groupIds: number[]) {
  const query = useQuery({
    queryKey: queryKeys.week(dates, groupIds),
    queryFn: () => loadWeek(dates, groupIds),
    enabled: groupIds.length > 0,
    // При смене недели или групп показываем прежние данные, чтобы сетка не мигала.
    placeholderData: keepPreviousData,
  });
  const data = query.data ?? EMPTY;
  return {
    ...data,
    isLoading: query.isFetching,
    error: query.error ? errorMessage(query.error) : null,
  };
}
