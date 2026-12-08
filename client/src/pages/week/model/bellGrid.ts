import type { BellSchedule, TimeSlot } from '@/shared/api/types';

/**
 * У каждой даты своя сетка звонков: назначенная на день или основная. Поэтому сетка недели
 * строится по номерам пар, а клетка берёт слот из сетки своей даты.
 */
export function bellGrid(
  dates: string[],
  slots: TimeSlot[],
  bells: BellSchedule[],
  dayBells: Record<string, number | null>,
) {
  const configuredDefaultId = bells.find((b) => b.is_default)?.id;
  const defaultBellId = configuredDefaultId ?? bells[0]?.id;
  const slotsOfBell = (bellId: number | null | undefined) =>
    slots.filter((s) => s.bell_schedule_id === bellId).sort((a, b) => a.lesson_number - b.lesson_number);
  const bellOn = (date: string) => dayBells[date] ?? defaultBellId;
  const slotsOn = (date: string) => slotsOfBell(bellOn(date));
  const slotAt = (date: string, lessonNumber: number) => slotsOn(date).find((s) => s.lesson_number === lessonNumber);
  /** Строки сетки недели — пары самой длинной сетки звонков. */
  const rows = dates.map(slotsOn).reduce((longest, list) => (list.length > longest.length ? list : longest), [] as TimeSlot[]);

  return { configuredDefaultId, defaultBellId, slotsOfBell, bellOn, slotsOn, slotAt, rows };
}
