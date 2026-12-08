import type { Department, Group, Specialization } from '@/shared/api/types';
import { addDays, fromIsoDate, startOfWeek, toIsoDate, weekdayIndex } from '@/shared/lib/date';
import { setSearchParams, useSearchParams } from '@/shared/lib/router';

export function defaultWeek(): string {
  const today = new Date();
  // В воскресенье обычно составляют следующую неделю.
  return toIsoDate(startOfWeek(weekdayIndex(today) === 6 ? addDays(today, 1) : today));
}

function parseWeek(value: string | null): string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(fromIsoDate(value).getTime())) return defaultWeek();
  return toIsoDate(startOfWeek(fromIsoDate(value)));
}

const idParam = (value: string | null) => Number(value) || null;

/**
 * Неделя и выбор групп: отделение → курс → одна группа или все группы курса.
 * Хранятся в адресе (#/?week=2026-12-07&department=1&course=2&group=12); группа главнее отделения и курса.
 */
export function useWeekFilter(groups: Group[], specializations: Specialization[], departments: Department[]) {
  const params = useSearchParams();
  const weekStart = parseWeek(params.get('week'));

  const departmentOf = (g: Group) => specializations.find((s) => s.id === g.specialization_id)?.department_id;
  const sortedGroups = [...groups].sort((a, b) => a.code.localeCompare(b.code, 'ru'));
  const chosen = groups.find((g) => g.id === idParam(params.get('group')));
  const departmentChoice = chosen ? departmentOf(chosen) : idParam(params.get('department'));
  const courseChoice = chosen ? chosen.course : idParam(params.get('course'));

  const departmentOptions = departments.filter((d) => sortedGroups.some((g) => departmentOf(g) === d.id));
  const department = departmentOptions.find((d) => d.id === departmentChoice) ?? departmentOptions[0];
  const departmentGroups = sortedGroups.filter((g) => departmentOf(g) === department?.id);
  const courses = [...new Set(departmentGroups.map((g) => g.course))].sort((a, b) => a - b);
  const course = courseChoice != null && courses.includes(courseChoice) ? courseChoice : courses[0];
  const courseGroups = departmentGroups.filter((g) => g.course === course);
  const single = chosen && courseGroups.includes(chosen) ? chosen : undefined;
  const shownGroups = single ? [single] : courseGroups;

  const select = (departmentId: number | undefined, courseNo: number | undefined, groupId: number | null) =>
    setSearchParams({ department: departmentId ?? null, course: courseNo ?? null, group: groupId });

  return {
    weekStart,
    sortedGroups,
    department,
    departmentOptions,
    course,
    courses,
    courseGroups,
    single,
    shownGroups,
    shownIds: new Set(shownGroups.map((g) => g.id)),
    shownLabel: single ? `группа ${single.code}` : `${department?.abbreviation ?? ''} ${course ?? ''} курс`.trim(),
    setWeek: (iso: string) => setSearchParams({ week: iso === defaultWeek() ? null : iso }),
    chooseDepartment: (id: number) => select(id, course, null),
    chooseCourse: (value: number) => select(department?.id, value, null),
    chooseGroup: (id: number | null) => select(department?.id, course, id),
    /** Показать курс группы; keepAll — оставить «все группы курса». */
    showGroupOf: (g: Group, keepAll: boolean) => select(departmentOf(g), g.course, keepAll ? null : g.id),
  };
}
