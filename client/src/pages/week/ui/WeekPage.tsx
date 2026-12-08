import { useMemo, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { errorMessage } from '@/shared/api/http';
import { scheduleApi } from '@/shared/api/resource';
import type {
  AcademicPeriod,
  BellSchedule,
  Classroom,
  Department,
  Discipline,
  Group,
  LessonType,
  Specialization,
  Teacher,
  TimeSlot,
  Workload,
} from '@/shared/api/types';
import { useBalances } from '@/shared/api/useBalances';
import { byId, useCollection } from '@/shared/api/useCollection';
import { lessonName, teacherShortName } from '@/shared/config/labels';
import { lessonTypeShort, typeColors } from '@/shared/config/lessonTypes';
import { WEEKDAYS_SHORT, addDays, formatDayLong, formatWeekRange, fromIsoDate, hhmm, startOfWeek, toIsoDate, weekdayIndex } from '@/shared/lib/date';
import { Button, ConfirmDelete, EmptyState, Notice, Segmented, SidePanel, Skeleton } from '@/shared/ui';
import { LessonPanel, type LessonPanelTarget, type QuickFillOption } from '@/widgets/lesson-panel';
import { findRoomConflicts } from '../model/conflicts';
import { useWeekData } from '../model/useWeekData';
import {
  buildClipboard,
  clearLessons,
  describeResult,
  moveLesson,
  pasteClipboard,
  placeFromWorkload,
  plural,
  type WeekClipboard,
} from '../model/weekOps';
import { SlipBody, WeekGrid, type CellDropData, type LessonDragData } from './WeekGrid';
import { WorkloadPalette, type PaletteDragData } from './WorkloadPalette';
import './WeekPage.css';

const DAYS_IN_WEEK = 6; // понедельник — суббота
const ALL_GROUPS = 0;

function defaultWeek(): string {
  const today = new Date();
  // В воскресенье обычно составляют следующую неделю.
  return toIsoDate(startOfWeek(weekdayIndex(today) === 6 ? addDays(today, 1) : today));
}

const dayNames = (dates: string[]) => dates.map((d) => WEEKDAYS_SHORT[weekdayIndex(fromIsoDate(d))]).join(', ');
const pairs = (n: number) => `${n} ${plural(n, 'пара', 'пары', 'пар')}`;

type DragData = LessonDragData | PaletteDragData;

export function WeekPage() {
  const [weekStart, setWeekStart] = useState(defaultWeek);
  const [departmentChoice, setDepartmentChoice] = useState<number | null>(null);
  const [courseChoice, setCourseChoice] = useState<number | null>(null);
  const [groupChoice, setGroupChoice] = useState<number>(ALL_GROUPS);
  const [version, setVersion] = useState(0);
  const [selectedDays, setSelectedDays] = useState<number[]>([]);
  const [clipboard, setClipboard] = useState<WeekClipboard | null>(null);
  const [onlyEmpty, setOnlyEmpty] = useState(false);
  const [target, setTarget] = useState<LessonPanelTarget | null>(null);
  const [showConflicts, setShowConflicts] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'info' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState<DragData | null>(null);

  const groups = useCollection<Group>('/catalog/student-groups');
  const specializations = useCollection<Specialization>('/catalog/specializations');
  const departments = useCollection<Department>('/catalog/departments');
  const slots = useCollection<TimeSlot>('/catalog/timeslots');
  const bells = useCollection<BellSchedule>('/catalog/bell-schedules');
  const disciplines = useCollection<Discipline>('/catalog/disciplines');
  const classrooms = useCollection<Classroom>('/catalog/classrooms');
  const teachers = useCollection<Teacher>('/teachers');
  const workload = useCollection<Workload>('/workload');
  const periods = useCollection<AcademicPeriod>('/catalog/academic-periods');
  const lessonTypes = useCollection<LessonType>('/catalog/lesson-types');

  const maps = {
    slot: useMemo(() => byId(slots.rows), [slots.rows]),
    discipline: useMemo(() => byId(disciplines.rows), [disciplines.rows]),
    classroom: useMemo(() => byId(classrooms.rows), [classrooms.rows]),
    teacher: useMemo(() => byId(teachers.rows), [teachers.rows]),
    group: useMemo(() => byId(groups.rows), [groups.rows]),
    specialization: useMemo(() => byId(specializations.rows), [specializations.rows]),
    lessonType: useMemo(() => byId(lessonTypes.rows), [lessonTypes.rows]),
  };

  // ---- Выбор: отделение (СПО / ВО) → курс → одна группа или все группы курса ----
  const departmentOf = (g: Group) => maps.specialization.get(g.specialization_id)?.department_id;
  const sortedGroups = useMemo(() => [...groups.rows].sort((a, b) => a.code.localeCompare(b.code, 'ru')), [groups.rows]);
  const departmentOptions = departments.rows.filter((d) => sortedGroups.some((g) => departmentOf(g) === d.id));
  const department = departmentOptions.find((d) => d.id === departmentChoice) ?? departmentOptions[0];
  const departmentGroups = sortedGroups.filter((g) => departmentOf(g) === department?.id);
  const courses = [...new Set(departmentGroups.map((g) => g.course))].sort((a, b) => a - b);
  const course = courseChoice != null && courses.includes(courseChoice) ? courseChoice : courses[0];
  const courseGroups = departmentGroups.filter((g) => g.course === course);
  const single = courseGroups.find((g) => g.id === groupChoice);
  const shownGroups = single ? [single] : courseGroups;
  const shownIds = new Set(shownGroups.map((g) => g.id));
  const shownLabel = single ? `группа ${single.code}` : `${department?.abbreviation ?? ''} ${course ?? ''} курс`.trim();

  const dates = useMemo(
    () => Array.from({ length: DAYS_IN_WEEK }, (_, i) => toIsoDate(addDays(fromIsoDate(weekStart), i))),
    [weekStart],
  );
  const today = toIsoDate(new Date());

  const week = useWeekData(dates, [...shownIds], version);
  const shownLessons = week.lessons.filter((l) => shownIds.has(l.group_id));
  const lessonsOf = (groupId: number) => shownLessons.filter((l) => l.group_id === groupId);

  // У каждой даты своя сетка звонков: назначенная на день или основная. Поэтому сетка недели
  // строится по номерам пар, а клетка берёт слот из сетки своей даты.
  const configuredDefaultId = bells.rows.find((b) => b.is_default)?.id;
  const defaultBellId = configuredDefaultId ?? bells.rows[0]?.id;
  const bellOn = (date: string) => week.bells[date] ?? defaultBellId;
  const slotsOfBell = (bellId: number | null | undefined) =>
    slots.rows.filter((s) => s.bell_schedule_id === bellId).sort((a, b) => a.lesson_number - b.lesson_number);
  const slotsOn = (date: string) => slotsOfBell(bellOn(date));
  const slotAt = (date: string, lessonNumber: number) => slotsOn(date).find((s) => s.lesson_number === lessonNumber);
  const rows = dates.map(slotsOn).reduce((longest, list) => (list.length > longest.length ? list : longest), [] as TimeSlot[]);

  // ---- Конфликты аудиторий по всем группам ----
  const conflicts = findRoomConflicts(week.lessons, maps.slot);
  const conflictIds = new Set(conflicts.flatMap((c) => c.lessons.map((l) => l.id)));

  // ---- Нагрузка показанных групп на семестр, в который попадает неделя ----
  const period = periods.rows.find((p) => p.start_date <= dates[DAYS_IN_WEEK - 1] && p.end_date >= dates[0]);
  const shownWorkload = workload.rows
    .filter((w) => shownIds.has(w.group_id) && w.academic_period_id === period?.id)
    .sort(
      (a, b) =>
        (maps.group.get(a.group_id)?.code ?? '').localeCompare(maps.group.get(b.group_id)?.code ?? '', 'ru') ||
        (maps.discipline.get(a.discipline_id)?.name ?? '').localeCompare(maps.discipline.get(b.discipline_id)?.name ?? '', 'ru'),
    );
  const { balances, isLoading: balancesLoading } = useBalances(shownWorkload, version);

  const weekCount = (w: Workload) =>
    lessonsOf(w.group_id).filter(
      (l) => l.discipline_id === w.discipline_id && week.teachers[l.id]?.some((t) => t.teacher_id === w.teacher_id),
    ).length;

  const targetGroupId = target?.kind === 'new' ? target.groupId : target?.lesson.group_id;
  const quickFill: QuickFillOption[] = shownWorkload
    .filter((w) => w.group_id === targetGroupId)
    .flatMap((w) => {
      const b = balances[w.id];
      if (!b) return [];
      const d = maps.discipline.get(w.discipline_id)?.name ?? 'Дисциплина';
      const t = maps.teacher.get(w.teacher_id);
      return lessonTypes.rows
        .filter((type) => (b.planned_hours[type.code] ?? 0) > 0)
        .map((type) => ({
          id: `${w.id}-${type.id}`,
          label: `${d}, ${lessonTypeShort(type).toLowerCase()}, ${t ? teacherShortName(t) : ''} (осталось ${b.remaining_hours[type.code]} ч)`,
          discipline_id: w.discipline_id,
          teacher_id: w.teacher_id,
          lesson_type_id: type.id,
        }));
    });

  // ---- Действия ----
  const refresh = () => setVersion((v) => v + 1);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setNotice(null);
    try {
      await fn();
    } catch (e) {
      setNotice({ tone: 'error', text: errorMessage(e) });
    } finally {
      setBusy(false);
      refresh();
    }
  };

  const goWeek = (shift: number) => {
    setTarget(null);
    setSelectedDays([]);
    setWeekStart(toIsoDate(addDays(fromIsoDate(weekStart), shift * 7)));
  };

  const chooseDepartment = (id: number) => {
    setTarget(null);
    setDepartmentChoice(id);
    setGroupChoice(ALL_GROUPS);
  };

  const chooseCourse = (value: number) => {
    setTarget(null);
    setCourseChoice(value);
    setGroupChoice(ALL_GROUPS);
  };

  const chooseGroup = (id: number) => {
    setTarget(null);
    setGroupChoice(id);
  };

  const toggleDay = (index: number, range: boolean) => {
    setSelectedDays((prev) => {
      if (range && prev.length > 0) {
        const start = Math.min(prev[0], index);
        const end = Math.max(prev[0], index);
        return Array.from({ length: end - start + 1 }, (_, i) => start + i);
      }
      return prev.includes(index) ? prev.filter((d) => d !== index) : [...prev, index].sort((a, b) => a - b);
    });
  };

  const selectedDates = selectedDays.map((i) => dates[i]);
  const selectedLessons = shownLessons.filter((l) => selectedDates.includes(l.date));
  const selectedBells = new Set(selectedDates.map(bellOn));
  const selectedBell = selectedBells.size === 1 ? String([...selectedBells][0]) : '';

  const copyDays = () => {
    const clip = buildClipboard(`${shownLabel}, ${dayNames(selectedDates)}`, selectedDates, shownLessons, week.teachers, maps.slot);
    setClipboard(clip);
    setNotice({
      tone: 'info',
      text: `Скопировано: ${pairs(clip.lessons.length)}. Выберите день, с которого вставить, — можно в другой неделе${
        clip.groupIds.length === 1 ? ' или в другую группу (выберите одну группу)' : ''
      }.`,
    });
  };

  // Одна группа в буфере и одна на экране — вставляем в неё (копия между группами), иначе каждую в саму себя.
  const groupOf = (sourceGroupId: number) =>
    clipboard?.groupIds.length === 1 && shownGroups.length === 1
      ? shownGroups[0].id
      : shownIds.has(sourceGroupId)
        ? sourceGroupId
        : null;

  const paste = () =>
    run(async () => {
      if (!clipboard) return;
      const result = await pasteClipboard(clipboard, {
        dates: dates.slice(selectedDays[0]),
        existing: shownLessons,
        mode: onlyEmpty ? 'only-empty' : 'replace',
        slotById: maps.slot,
        slotAt,
        groupOf,
      });
      setNotice(describeResult('Вставлено', result));
    });

  const clearDays = () =>
    run(async () => {
      const result = await clearLessons(selectedLessons);
      setTarget(null);
      setNotice(describeResult('Удалено', result));
    });

  /** Сетка звонков на выделенные дни — общая для всех групп. */
  const setBellForSelected = (bellId: number) =>
    run(async () => {
      for (const d of selectedDates) {
        await scheduleApi.setDayBell(d, bellId === configuredDefaultId ? null : bellId, week.bells[d] != null);
      }
      const name = bells.rows.find((b) => b.id === bellId)?.name;
      setNotice({
        tone: 'info',
        text: `Сетка «${name}» назначена на ${dayNames(selectedDates)} для всех групп.${
          selectedLessons.length ? ' Пары, поставленные по прежней сетке, в этих днях не показываются — перенесите их.' : ''
        }`,
      });
    });

  const copyWeekToNext = () =>
    run(async () => {
      const clip = buildClipboard(`${shownLabel}, ${formatWeekRange(weekStart)}`, dates, shownLessons, week.teachers, maps.slot);
      const nextDates = dates.map((d) => toIsoDate(addDays(fromIsoDate(d), 7)));
      const [nextLessons, nextBells] = await Promise.all([
        Promise.all(nextDates.map((d) => scheduleApi.day(d))).then((days) => days.flat()),
        Promise.all(nextDates.map((d) => scheduleApi.dayBell(d))),
      ]);
      const result = await pasteClipboard(clip, {
        dates: nextDates,
        existing: nextLessons.filter((l) => shownIds.has(l.group_id)),
        mode: 'only-empty',
        slotById: maps.slot,
        slotAt: (date, lessonNumber) =>
          slotsOfBell(nextBells[nextDates.indexOf(date)] ?? defaultBellId).find((s) => s.lesson_number === lessonNumber),
        groupOf: (id) => id,
      });
      setTarget(null);
      setSelectedDays([]);
      setWeekStart(nextDates[0]);
      setNotice(describeResult('Скопировано на следующую неделю', result));
    });

  // ---- Перетаскивание ----
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 5 } }),
  );

  const onDragStart = (e: DragStartEvent) => setDragging((e.active.data.current as DragData) ?? null);

  const onDragEnd = (e: DragEndEvent) => {
    setDragging(null);
    const drag = e.active.data.current as DragData | undefined;
    const cell = e.over?.data.current as CellDropData | undefined;
    if (!drag || !cell) return;

    const ownGroupId = drag.kind === 'lesson' ? drag.lesson.group_id : drag.group_id;
    if (cell.groupId !== ownGroupId) {
      setNotice({ tone: 'error', text: `Пару группы ${maps.group.get(ownGroupId)?.code} можно поставить только в сетку этой группы.` });
      return;
    }

    if (drag.kind === 'lesson') {
      const l = drag.lesson;
      if (l.date === cell.date && l.timeslot_id === cell.slotId) return;
      run(async () => {
        await moveLesson(l, cell.date, cell.slotId);
        const slot = maps.slot.get(cell.slotId);
        setNotice({ tone: 'info', text: `«${drag.label}» перенесена на ${formatDayLong(cell.date).toLowerCase()}, ${slot?.lesson_number} пару.` });
      });
    } else {
      run(async () => {
        const created = await placeFromWorkload(drag, cell.groupId, cell.date, cell.slotId);
        setTarget({ kind: 'lesson', lesson: created });
        setShowConflicts(false);
        setNotice({ tone: 'info', text: `Пара поставлена. Выберите для неё аудиторию в панели справа.` });
      });
    }
  };

  // ---- Отрисовка ----
  const dragType = dragging
    ? maps.lessonType.get(dragging.kind === 'lesson' ? dragging.lesson.lesson_type_id : dragging.lesson_type_id)
    : undefined;
  const rowNumbers = new Set(rows.map((r) => r.lesson_number));
  const offGrid = shownLessons.filter((l) => !rowNumbers.has(maps.slot.get(l.timeslot_id)?.lesson_number ?? -1));
  const structureLoading =
    (groups.isLoading && !groups.rows.length) ||
    (specializations.isLoading && !specializations.rows.length) ||
    (slots.isLoading && !slots.rows.length);
  const hasSelection = selectedDays.length > 0;
  const newCell = target?.kind === 'new' ? { groupId: target.groupId, date: target.date, slotId: target.timeslotId } : null;

  const lookups = {
    groups: sortedGroups,
    slots: target ? slotsOn(target.kind === 'lesson' ? target.lesson.date : target.date) : rows,
    disciplines: [...disciplines.rows].sort((a, b) => a.name.localeCompare(b.name, 'ru')),
    classrooms: [...classrooms.rows].sort((a, b) => a.name.localeCompare(b.name, 'ru', { numeric: true })),
    teachers: [...teachers.rows].sort((a, b) => a.last_name.localeCompare(b.last_name, 'ru')),
    lessonTypes: lessonTypes.rows,
  };

  return (
    <DndContext sensors={sensors} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setDragging(null)}>
      <div className="page">
        <header className="page-header">
          <div>
            <h1>Расписание {formatWeekRange(weekStart)}</h1>
            <p>
              {single ? `Группа ${single.code}` : `${shownLabel}: групп ${shownGroups.length}`}
              {shownLessons.length > 0 && `, ${pairs(shownLessons.length)} за неделю`}. Перетаскивайте пары из нагрузки в
              клетки и между днями — всё сохраняется сразу.
            </p>
          </div>
          <div className="page-header-actions">
            <div className="day-nav">
              <Button variant="secondary" onClick={() => goWeek(-1)} aria-label="Предыдущая неделя">
                <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                  <path d="M9 2L4 7l5 5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </Button>
              <Button variant="secondary" onClick={() => goWeek(1)} aria-label="Следующая неделя">
                <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                  <path d="M5 2l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </Button>
              {weekStart !== defaultWeek() && (
                <Button variant="ghost" onClick={() => setWeekStart(defaultWeek())}>
                  Текущая неделя
                </Button>
              )}
            </div>
            <button
              type="button"
              className={`conflicts-btn ${conflicts.length ? 'has-conflicts' : ''}`}
              onClick={() => {
                setTarget(null);
                setShowConflicts(true);
              }}
            >
              {conflicts.length ? 'Конфликты' : 'Конфликтов нет'}
              {conflicts.length > 0 && <span className="conflicts-count">{conflicts.length}</span>}
            </button>
          </div>
        </header>

        {department && course != null && (
          <div className="week-filters">
            <Segmented
              label="Отделение"
              value={department.id}
              onChange={chooseDepartment}
              options={departmentOptions.map((d) => ({ value: d.id, label: d.abbreviation }))}
            />
            <Segmented
              label="Курс"
              value={course}
              onChange={chooseCourse}
              options={courses.map((c) => ({ value: c, label: `${c} курс` }))}
            />
            <select
              className="select week-group-select"
              value={single?.id ?? ALL_GROUPS}
              onChange={(e) => chooseGroup(Number(e.target.value))}
              aria-label="Группа"
            >
              <option value={ALL_GROUPS}>Все группы курса</option>
              {courseGroups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.code}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="page-body week-body">
          <section className="page-content">
            <div className={`day-bar ${hasSelection ? 'is-active' : ''}`} aria-live="polite">
              {!hasSelection ? (
                <>
                  <p className="day-bar-hint">
                    Отметьте дни в шапке, чтобы скопировать, очистить их или сменить сетку звонков. Shift + клик выбирает диапазон.
                    {clipboard && ` В буфере: ${clipboard.label}.`}
                  </p>
                  <Button size="sm" className="day-bar-reset" onClick={copyWeekToNext} disabled={busy || shownLessons.length === 0}>
                    Скопировать неделю на следующую
                  </Button>
                </>
              ) : (
                <>
                  <span className="day-bar-selection">
                    Выбрано: <b>{dayNames(selectedDates)}</b>
                  </span>
                  <div className="day-bar-actions">
                    <Button size="sm" onClick={copyDays} disabled={busy}>
                      Скопировать
                    </Button>
                    <ConfirmDelete
                      onConfirm={clearDays}
                      label={selectedDays.length === 1 ? 'Очистить день' : 'Очистить дни'}
                      title={`Очистить ${selectedDays.length === 1 ? 'день' : 'дни'}: ${shownLabel}?`}
                      text={`Будут удалены все пары (${shownLabel}) за ${dayNames(selectedDates)}: ${pairs(selectedLessons.length)}. Это действие нельзя отменить.`}
                    />
                    {clipboard && (
                      <span className="day-bar-paste">
                        <Button size="sm" variant="primary" onClick={paste} busy={busy}>
                          Вставить с {WEEKDAYS_SHORT[weekdayIndex(fromIsoDate(dates[selectedDays[0]]))]}
                        </Button>
                        <span className="muted">{clipboard.label}</span>
                        <label className="check">
                          <input type="checkbox" checked={onlyEmpty} onChange={(e) => setOnlyEmpty(e.target.checked)} />
                          Только в окна
                        </label>
                      </span>
                    )}
                    {bells.rows.length > 1 && (
                      <label className="day-bar-bell" title="Сетка звонков на выбранные дни — общая для всех групп">
                        Звонки
                        <select
                          className="select"
                          value={selectedBell}
                          disabled={busy}
                          onChange={(e) => e.target.value && setBellForSelected(Number(e.target.value))}
                        >
                          {selectedBell === '' && <option value="">разные</option>}
                          {bells.rows.map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.name}
                              {b.is_default ? ' (основная)' : ''}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </div>
                  <Button size="sm" variant="ghost" onClick={() => setSelectedDays([])} className="day-bar-reset">
                    Снять выделение
                  </Button>
                </>
              )}
            </div>

            {notice && (
              <div className="day-notice">
                <Notice
                  tone={notice.tone}
                  action={
                    <Button size="sm" variant="ghost" onClick={() => setNotice(null)}>
                      Скрыть
                    </Button>
                  }
                >
                  {notice.text}
                </Notice>
              </div>
            )}
            {week.error && (
              <div className="day-notice">
                <Notice tone="error" action={<Button size="sm" onClick={refresh}>Повторить</Button>}>
                  Не удалось загрузить неделю. {week.error}
                </Notice>
              </div>
            )}
            {offGrid.length > 0 && (
              <div className="day-notice">
                <Notice>Ещё {offGrid.length} зан. стоят в парах, которых нет в сетке недели, и здесь не показаны.</Notice>
              </div>
            )}

            {structureLoading ? (
              <div className="sheet">
                <Skeleton rows={6} />
              </div>
            ) : shownGroups.length === 0 || rows.length === 0 ? (
              <div className="sheet">
                <EmptyState title="Не хватает справочников">
                  Чтобы составлять расписание, добавьте отделения, специальности, группы и пары основной сетки звонков в
                  разделе «Справочники».
                </EmptyState>
              </div>
            ) : (
              <div className="week-groups">
                {shownGroups.map((g) => (
                  <section key={g.id} className="week-group">
                    {shownGroups.length > 1 && (
                      <h2 className="week-group-title">
                        {g.code} <span className="muted">{maps.specialization.get(g.specialization_id)?.name}</span>
                      </h2>
                    )}
                    <WeekGrid
                      groupId={g.id}
                      groupCode={g.code}
                      dates={dates}
                      today={today}
                      slots={rows}
                      slotAt={slotAt}
                      lessons={lessonsOf(g.id)}
                      teachers={week.teachers}
                      disciplines={maps.discipline}
                      classrooms={maps.classroom}
                      lessonTypes={maps.lessonType}
                      conflictIds={conflictIds}
                      selectedDays={selectedDays}
                      selectedLessonId={target?.kind === 'lesson' ? target.lesson.id : null}
                      newCell={newCell}
                      isLoading={week.isLoading || busy}
                      onToggleDay={toggleDay}
                      onOpenLesson={(lesson) => {
                        setShowConflicts(false);
                        setTarget({ kind: 'lesson', lesson });
                      }}
                      onOpenNew={(cell) => {
                        setShowConflicts(false);
                        setTarget({ kind: 'new', groupId: cell.groupId, timeslotId: cell.slotId, date: cell.date });
                      }}
                    />
                  </section>
                ))}
              </div>
            )}
          </section>

          {target ? (
            <LessonPanel
              key={target.kind === 'lesson' ? `l${target.lesson.id}` : `n${target.groupId}-${target.timeslotId}-${target.date}`}
              target={target}
              lookups={lookups}
              quickFill={quickFill}
              onClose={() => setTarget(null)}
              onChanged={refresh}
            />
          ) : showConflicts ? (
            <SidePanel
              title="Конфликты аудиторий"
              subtitle={conflicts.length ? `На этой неделе: ${conflicts.length}` : 'Ни одна аудитория не занята дважды'}
              onClose={() => setShowConflicts(false)}
            >
              {conflicts.length === 0 ? (
                <EmptyState title="Всё сходится">
                  Пересечения групп и преподавателей сервер не допускает, а аудитории на этой неделе не пересекаются.
                </EmptyState>
              ) : (
                <ul className="conflict-list">
                  {conflicts.map((c) => {
                    const slot = maps.slot.get(c.lessons[0].timeslot_id);
                    return (
                      <li key={`${c.date}-${c.classroomId}-${c.lessons[0].id}`}>
                        <button
                          type="button"
                          className="conflict-item"
                          onClick={() => {
                            // Показываем курс группы этой пары и открываем её.
                            const lesson = c.lessons.find((l) => shownIds.has(l.group_id)) ?? c.lessons[0];
                            const g = maps.group.get(lesson.group_id);
                            if (g) {
                              setDepartmentChoice(departmentOf(g) ?? null);
                              setCourseChoice(g.course);
                              setGroupChoice((prev) => (prev === ALL_GROUPS ? ALL_GROUPS : g.id));
                            }
                            setShowConflicts(false);
                            setTarget({ kind: 'lesson', lesson });
                          }}
                        >
                          <span className="conflict-where">
                            {formatDayLong(c.date)}, {slot?.lesson_number} пара, {slot && hhmm(slot.start_time)}
                          </span>
                          <span className="conflict-what">Аудитория {maps.classroom.get(c.classroomId)?.name}</span>
                          {c.lessons.map((l) => (
                            <span key={l.id} className="conflict-reason">
                              {maps.group.get(l.group_id)?.code}: {lessonName(l, maps.discipline)}
                            </span>
                          ))}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </SidePanel>
          ) : (
            <WorkloadPalette
              title={single ? `Нагрузка ${single.code}` : `Нагрузка: ${shownLabel}`}
              groupLabel={single ? undefined : (id) => maps.group.get(id)?.code ?? ''}
              periodName={period?.name}
              rows={shownWorkload}
              balances={balances}
              disciplines={maps.discipline}
              teachers={maps.teacher}
              lessonTypes={lessonTypes.rows}
              weekCount={weekCount}
              isLoading={workload.isLoading || balancesLoading}
            />
          )}
        </div>
      </div>

      <DragOverlay dropAnimation={null}>
        {dragging ? (
          <div className="slip drag-overlay" style={typeColors(dragType)}>
            <SlipBody name={dragging.label} type={dragType} />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
