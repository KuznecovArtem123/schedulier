export const WEEKDAYS = ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'];
export const WEEKDAYS_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const MONTHS_GEN = [
  'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
  'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря',
];

export function toIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function fromIsoDate(iso: string): Date {
  return new Date(`${iso}T00:00:00`);
}

export function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

/** Понедельник недели, в которую попадает дата. */
export function startOfWeek(date: Date): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const shift = (d.getDay() + 6) % 7;
  return addDays(d, -shift);
}

/** 0 — понедельник, 6 — воскресенье. */
export function weekdayIndex(date: Date): number {
  return (date.getDay() + 6) % 7;
}

export function formatDayLong(iso: string): string {
  const d = fromIsoDate(iso);
  return `${WEEKDAYS[weekdayIndex(d)]}, ${d.getDate()} ${MONTHS_GEN[d.getMonth()]}`;
}

export function formatDayShort(iso: string): string {
  const d = fromIsoDate(iso);
  return `${d.getDate()} ${MONTHS_GEN[d.getMonth()]}`;
}

/** «30 ноября – 5 декабря», «1 – 6 декабря» */
export function formatWeekRange(mondayIso: string, days = 6): string {
  const start = fromIsoDate(mondayIso);
  const end = addDays(start, days - 1);
  if (start.getMonth() === end.getMonth()) {
    return `${start.getDate()} – ${end.getDate()} ${MONTHS_GEN[end.getMonth()]}`;
  }
  return `${start.getDate()} ${MONTHS_GEN[start.getMonth()]} – ${end.getDate()} ${MONTHS_GEN[end.getMonth()]}`;
}

/** «08:30:00» → «08:30» */
export function hhmm(time: string): string {
  return time.slice(0, 5);
}

export function timeToMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

// В воскресенье уже составляют следующую неделю.
export function defaultWeek(): string {
  const today = new Date();
  return toIsoDate(startOfWeek(weekdayIndex(today) === 6 ? addDays(today, 1) : today));
}
