import type { ApiLessonType, CountedLessonType, Workload } from '@/shared/api/types';
import type { CSSProperties } from 'react';

export const LESSON_TYPES: { value: ApiLessonType; label: string; short: string }[] = [
  { value: 'lecture', label: 'Лекция', short: 'Лекция' },
  { value: 'practice', label: 'Практика', short: 'Практика' },
  { value: 'lab', label: 'Лабораторная', short: 'Лаб.' },
  { value: 'consultation', label: 'Консультация', short: 'Конс.' },
  { value: 'educational_practice', label: 'Учебная практика', short: 'Уч. практ.' },
  { value: 'industrial_practice', label: 'Производственная практика', short: 'Произв. практ.' },
  { value: 'defense', label: 'Защита', short: 'Защита' },
  { value: 'curator_hour', label: 'Кураторский час', short: 'Кур. час' },
];

export const LESSON_TYPE_LABEL = Object.fromEntries(LESSON_TYPES.map((t) => [t.value, t.label])) as Record<
  ApiLessonType,
  string
>;

export const LESSON_TYPE_SHORT = Object.fromEntries(LESSON_TYPES.map((t) => [t.value, t.short])) as Record<
  ApiLessonType,
  string
>;

/** Поля плана нагрузки и вид занятия, который в них засчитывается (как в workload/service.py). */
export const PLAN_FIELDS: { key: keyof Workload; type: CountedLessonType }[] = [
  { key: 'plan_lectures', type: 'lecture' },
  { key: 'plan_practices', type: 'practice' },
  { key: 'plan_labs', type: 'lab' },
  { key: 'plan_consultations', type: 'consultation' },
  { key: 'plan_educational_practice', type: 'educational_practice' },
  { key: 'plan_industrial_practice', type: 'industrial_practice' },
];

/** CSS-переменные цвета для типа занятия. */
export function typeColors(type: ApiLessonType | undefined) {
  const t = type ?? 'curator_hour';
  return {
    '--slip-bg': `var(--t-${t}-bg)`,
    '--slip-fg': `var(--t-${t}-fg)`,
  } as CSSProperties;
}
