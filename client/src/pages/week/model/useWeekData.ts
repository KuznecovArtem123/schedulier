import { useEffect, useState } from 'react';
import { useConnection } from '@/shared/api/connection';
import { errorMessage } from '@/shared/api/http';
import { scheduleApi } from '@/shared/api/resource';
import type { ApiLesson, LessonTeacherDisplay } from '@/shared/api/types';

interface WeekState {
  key: string;
  lessons: ApiLesson[];
  teachers: Record<number, LessonTeacherDisplay[]>;
  error: string | null;
}

/**
 * Занятия всех групп за неделю (нужны для проверки аудиторий)
 * и преподаватели занятий выбранной группы.
 */
export function useWeekData(dates: string[], groupId: number | undefined, version: number) {
  const mode = useConnection((s) => s.mode);
  const datesKey = dates.join(',');
  const key = `${mode}:${datesKey}:${groupId}:${version}`;
  const [state, setState] = useState<WeekState | null>(null);

  useEffect(() => {
    if (mode === 'checking' || groupId == null) return;
    let cancelled = false;
    (async () => {
      try {
        const perDay = await Promise.all(datesKey.split(',').map((d) => scheduleApi.day(d)));
        const lessons = perDay.flat();
        const own = lessons.filter((l) => l.group_id === groupId);
        const lists = await Promise.all(own.map((l) => scheduleApi.lessonTeachers(l.id)));
        if (!cancelled) {
          setState({ key, lessons, teachers: Object.fromEntries(own.map((l, i) => [l.id, lists[i]])), error: null });
        }
      } catch (e) {
        if (!cancelled) setState({ key, lessons: [], teachers: {}, error: errorMessage(e) });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [key, mode, datesKey, groupId]);

  const ready = state?.key === key;
  return {
    // Во время перезагрузки показываем прежние данные, чтобы сетка не мигала.
    lessons: state?.lessons ?? [],
    teachers: state?.teachers ?? {},
    isLoading: !ready,
    error: ready ? (state?.error ?? null) : null,
  };
}
