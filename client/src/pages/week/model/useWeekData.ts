import { useEffect, useState } from 'react';
import { errorMessage } from '@/shared/api/http';
import { scheduleApi } from '@/shared/api/resource';
import type { ApiLesson, LessonTeacherDisplay } from '@/shared/api/types';

interface WeekState {
  key: string;
  lessons: ApiLesson[];
  teachers: Record<number, LessonTeacherDisplay[]>;
  /** Сетка звонков, назначенная на дату; null — действует основная. */
  bells: Record<string, number | null>;
  error: string | null;
}

/**
 * Занятия всех групп за неделю (нужны для проверки аудиторий),
 * преподаватели занятий показанных групп и сетки звонков по датам.
 */
export function useWeekData(dates: string[], groupIds: number[], version: number) {
  const datesKey = dates.join(',');
  const groupsKey = groupIds.join(',');
  const key = `${datesKey}:${groupsKey}:${version}`;
  const [state, setState] = useState<WeekState | null>(null);

  useEffect(() => {
    if (!groupsKey) return;
    const shown = new Set(groupsKey.split(',').map(Number));
    let cancelled = false;
    (async () => {
      try {
        const list = datesKey.split(',');
        const [perDay, bells] = await Promise.all([
          Promise.all(list.map((d) => scheduleApi.day(d))),
          Promise.all(list.map((d) => scheduleApi.dayBell(d))),
        ]);
        const lessons = perDay.flat();
        const own = lessons.filter((l) => shown.has(l.group_id));
        const lists = await Promise.all(own.map((l) => scheduleApi.lessonTeachers(l.id)));
        if (!cancelled) {
          setState({
            key,
            lessons,
            teachers: Object.fromEntries(own.map((l, i) => [l.id, lists[i]])),
            bells: Object.fromEntries(list.map((d, i) => [d, bells[i]])),
            error: null,
          });
        }
      } catch (e) {
        if (!cancelled) setState({ key, lessons: [], teachers: {}, bells: {}, error: errorMessage(e) });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [key, datesKey, groupsKey]);

  const ready = state?.key === key;
  return {
    // Во время перезагрузки показываем прежние данные, чтобы сетка не мигала.
    lessons: state?.lessons ?? [],
    teachers: state?.teachers ?? {},
    bells: state?.bells ?? {},
    isLoading: !ready,
    error: ready ? (state?.error ?? null) : null,
  };
}
