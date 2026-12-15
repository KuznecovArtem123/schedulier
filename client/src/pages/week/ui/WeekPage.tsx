import { useMemo, useState } from 'react';
import { errorMessage } from '@/shared/api/http';
import { useInvalidateSchedule } from '@/shared/api/queryClient';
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
  TeacherDiscipline,
  TimeSlot,
  Workload,
} from '@/shared/api/types';
import { useBalances } from '@/shared/api/useBalances';
import { byId, useCollection } from '@/shared/api/useCollection';
import { teacherShortName } from '@/shared/config/labels';
import { lessonTypeShort } from '@/shared/config/lessonTypes';
import { addDays, defaultWeek, formatDayLong, formatWeekRange, fromIsoDate, toIsoDate } from '@/shared/lib/date';
import { Button, EmptyState, Notice, Skeleton } from '@/shared/ui';
import { LessonPanel, type LessonPanelTarget, type QuickFillOption } from '@/widgets/lesson-panel';
import { bellGrid } from '../model/bellGrid';
import { findConflicts, useResolvedConflicts } from '../model/conflicts';
import { useWeekFilter } from '../model/useWeekFilter';
import { useWeekData } from '../model/useWeekData';
import {
  buildClipboard,
  clearLessons,
  dayNames,
  describeResult,
  moveLesson,
  pairs,
  pasteClipboard,
  placeFromWorkload,
  type WeekClipboard,
} from '../model/weekOps';
import { ConflictsPanel } from './ConflictsPanel';
import { DayBar } from './DayBar';
import { GroupFilter } from './GroupFilter';
import { WeekDnd, type DragData } from './WeekDnd';
import { WeekGrid, type CellDropData } from './WeekGrid';
import { WorkloadPalette } from './WorkloadPalette';
import './WeekPage.css';

const DAYS_IN_WEEK = 6; // понедельник — суббота

export function WeekPage() {
  const [selectedDays, setSelectedDays] = useState<number[]>([]);
  const [clipboard, setClipboard] = useState<WeekClipboard | null>(null);
  const [onlyEmpty, setOnlyEmpty] = useState(false);
  const [target, setTarget] = useState<LessonPanelTarget | null>(null);
  const [showConflicts, setShowConflicts] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'info' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const groups = useCollection<Group>('/catalog/student-groups');
  const specializations = useCollection<Specialization>('/catalog/specializations');
  const departments = useCollection<Department>('/catalog/departments');
  const slots = useCollection<TimeSlot>('/catalog/timeslots');
  const bells = useCollection<BellSchedule>('/catalog/bell-schedules');
  const disciplines = useCollection<Discipline>('/catalog/disciplines');
  const classrooms = useCollection<Classroom>('/catalog/classrooms');
  const teachers = useCollection<Teacher>('/teachers');
  const teacherDisciplines = useCollection<TeacherDiscipline>('/teachers/disciplines');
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

  const filter = useWeekFilter(groups.rows, specializations.rows, departments.rows);
  const { weekStart, single, shownGroups, shownIds, shownLabel } = filter;

  const dates = useMemo(
    () => Array.from({ length: DAYS_IN_WEEK }, (_, i) => toIsoDate(addDays(fromIsoDate(weekStart), i))),
    [weekStart],
  );
  const today = toIsoDate(new Date());

  const week = useWeekData(dates, [...shownIds]);
  const shownLessons = week.lessons.filter((l) => shownIds.has(l.group_id));
  const lessonsOf = (groupId: number) => shownLessons.filter((l) => l.group_id === groupId);
  const grid = bellGrid(dates, slots.rows, bells.rows, week.bells);

  const conflicts = findConflicts(week.lessons, maps.slot, maps.classroom, maps.group, week.teachersByLesson);
  const { resolved, toggle: toggleResolved } = useResolvedConflicts();
  const openConflicts = conflicts.filter((c) => !resolved.has(c.key));
  const conflictIds = new Set(openConflicts.flatMap((c) => c.lessons.map((l) => l.id)));

  // Нагрузка показанных групп на семестр, в который попадает неделя
  const period = periods.rows.find((p) => p.start_date <= dates[DAYS_IN_WEEK - 1] && p.end_date >= dates[0]);
  const shownWorkload = workload.rows
    .filter((w) => shownIds.has(w.group_id) && w.academic_period_id === period?.id)
    .sort(
      (a, b) =>
        (maps.group.get(a.group_id)?.code ?? '').localeCompare(maps.group.get(b.group_id)?.code ?? '', 'ru') ||
        (maps.discipline.get(a.discipline_id)?.name ?? '').localeCompare(maps.discipline.get(b.discipline_id)?.name ?? '', 'ru'),
    );
  const { balances, isLoading: balancesLoading } = useBalances(shownWorkload);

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
  const refresh = useInvalidateSchedule();

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setNotice(null);
    try {
      await fn();
    } catch (e) {
      setNotice({ tone: 'error', text: errorMessage(e) });
    } finally {
      setBusy(false);
      void refresh();
    }
  };

  const setWeek = (iso: string) => {
    setTarget(null);
    setSelectedDays([]);
    filter.setWeek(iso);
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
  const selectedBells = new Set(selectedDates.map(grid.bellOn));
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
        slotAt: grid.slotAt,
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
        await scheduleApi.setDayBell(d, bellId === grid.configuredDefaultId ? null : bellId, week.bells[d] != null);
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
          grid
            .slotsOfBell(nextBells[nextDates.indexOf(date)] ?? grid.defaultBellId)
            .find((s) => s.lesson_number === lessonNumber),
        groupOf: (id) => id,
      });
      setWeek(nextDates[0]);
      setNotice(describeResult('Скопировано на следующую неделю', result));
    });

  const onDrop = (drag: DragData, cell: CellDropData) => {
    const ownGroupId = drag.kind === 'lesson' ? drag.lesson.group_id : drag.group_id;
    if (cell.groupId !== ownGroupId) {
      setNotice({ tone: 'error', text: `Пару группы ${maps.group.get(ownGroupId)?.code} можно поставить только в сетку этой группы.` });
      return;
    }

    if (drag.kind === 'lesson') {
      const l = drag.lesson;
      if (l.date === cell.date && l.timeslot_id === cell.slotId) return;
      void run(async () => {
        await moveLesson(l, cell.date, cell.slotId);
        const slot = maps.slot.get(cell.slotId);
        setNotice({ tone: 'info', text: `«${drag.label}» перенесена на ${formatDayLong(cell.date).toLowerCase()}, ${slot?.lesson_number} пару.` });
      });
    } else {
      void run(async () => {
        const created = await placeFromWorkload(drag, cell.groupId, cell.date, cell.slotId);
        setTarget({ kind: 'lesson', lesson: created });
        setShowConflicts(false);
        setNotice({ tone: 'info', text: `Пара поставлена. Выберите для неё аудиторию в панели справа.` });
      });
    }
  };

  // ---- Отрисовка ----
  const rowNumbers = new Set(grid.rows.map((r) => r.lesson_number));
  const offGrid = shownLessons.filter((l) => !rowNumbers.has(maps.slot.get(l.timeslot_id)?.lesson_number ?? -1));
  const structureLoading =
    (groups.isLoading && !groups.rows.length) ||
    (specializations.isLoading && !specializations.rows.length) ||
    (slots.isLoading && !slots.rows.length);
  const newCell = target?.kind === 'new' ? { groupId: target.groupId, date: target.date, slotId: target.timeslotId } : null;

  const lookups = {
    groups: filter.sortedGroups,
    slots: target ? grid.slotsOn(target.kind === 'lesson' ? target.lesson.date : target.date) : grid.rows,
    disciplines: [...disciplines.rows].sort((a, b) => a.name.localeCompare(b.name, 'ru')),
    classrooms: [...classrooms.rows].sort((a, b) => a.name.localeCompare(b.name, 'ru', { numeric: true })),
    teachers: [...teachers.rows].sort((a, b) => a.last_name.localeCompare(b.last_name, 'ru')),
    teacherDisciplines: teacherDisciplines.rows,
    lessonTypes: lessonTypes.rows,
  };

  return (
    <WeekDnd lessonTypes={maps.lessonType} onDrop={onDrop}>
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
              <Button variant="secondary" onClick={() => setWeek(toIsoDate(addDays(fromIsoDate(weekStart), -7)))} aria-label="Предыдущая неделя">
                <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                  <path d="M9 2L4 7l5 5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </Button>
              <Button variant="secondary" onClick={() => setWeek(toIsoDate(addDays(fromIsoDate(weekStart), 7)))} aria-label="Следующая неделя">
                <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                  <path d="M5 2l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </Button>
              {weekStart !== defaultWeek() && (
                <Button variant="ghost" onClick={() => setWeek(defaultWeek())}>
                  Текущая неделя
                </Button>
              )}
            </div>
            <button
              type="button"
              className={`conflicts-btn ${openConflicts.length ? 'has-conflicts' : ''}`}
              onClick={() => {
                setTarget(null);
                setShowConflicts(true);
              }}
            >
              {openConflicts.length ? 'Конфликты' : 'Конфликтов нет'}
              {openConflicts.length > 0 && <span className="conflicts-count">{openConflicts.length}</span>}
            </button>
          </div>
        </header>

        <GroupFilter filter={filter} onChange={() => setTarget(null)} />

        <div className="page-body week-body">
          <section className="page-content">
            <DayBar
              selectedDates={selectedDates}
              selectedLessonCount={selectedLessons.length}
              shownLabel={shownLabel}
              clipboard={clipboard}
              onlyEmpty={onlyEmpty}
              bells={bells.rows}
              selectedBell={selectedBell}
              busy={busy}
              canCopyWeek={shownLessons.length > 0}
              onOnlyEmptyChange={setOnlyEmpty}
              onCopy={copyDays}
              onClear={clearDays}
              onPaste={paste}
              onSetBell={setBellForSelected}
              onCopyWeek={copyWeekToNext}
              onReset={() => setSelectedDays([])}
            />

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
            ) : shownGroups.length === 0 || grid.rows.length === 0 ? (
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
                      slots={grid.rows}
                      slotAt={grid.slotAt}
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
            />
          ) : showConflicts ? (
            <ConflictsPanel
              conflicts={conflicts}
              resolved={resolved}
              onToggle={toggleResolved}
              slots={maps.slot}
              classrooms={maps.classroom}
              teachers={maps.teacher}
              groups={maps.group}
              disciplines={maps.discipline}
              onClose={() => setShowConflicts(false)}
              onOpen={(c) => {
                // Показываем курс группы этой пары и открываем её.
                const lesson = c.lessons.find((l) => shownIds.has(l.group_id)) ?? c.lessons[0];
                const g = maps.group.get(lesson.group_id);
                if (g) filter.showGroupOf(g, !single);
                setShowConflicts(false);
                setTarget({ kind: 'lesson', lesson });
              }}
            />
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
    </WeekDnd>
  );
}
