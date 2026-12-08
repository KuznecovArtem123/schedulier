import type { LessonType } from '@/shared/api/types';
import type { CSSProperties } from 'react';

// Сами виды занятий приходят из /catalog/lesson-types. Здесь только оформление по коду:
// короткая подпись и цвет (переменные --t-<code>-bg/fg в index.css).
const SHORT: Record<string, string> = {
  lecture: 'Лекция',
  practice: 'Практика',
  lab: 'Лаб.',
  consultation: 'Конс.',
  educational_practice: 'Уч. практ.',
  industrial_practice: 'Произв. практ.',
  defense: 'Защита',
  curator_hour: 'Кур. час',
};

/** Виды, которые сервер не засчитывает в нагрузку (NON_COUNTED_TYPES в workload/service.py). */
export const NON_COUNTED_CODES = new Set(['defense', 'curator_hour']);

export function lessonTypeShort(type: LessonType | undefined): string {
  return type ? (SHORT[type.code] ?? type.name) : 'Занятие';
}

/** CSS-переменные цвета для вида занятия; у новых видов — нейтральный цвет. */
export function typeColors(type: LessonType | undefined) {
  const code = type && type.code in SHORT ? type.code : 'curator_hour';
  return {
    '--slip-bg': `var(--t-${code}-bg)`,
    '--slip-fg': `var(--t-${code}-fg)`,
  } as CSSProperties;
}
