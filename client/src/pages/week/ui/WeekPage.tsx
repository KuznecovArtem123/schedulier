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
  Discipline,
  Group,
  LessonType,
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

function defaultWeek(): string {
  const today = new Date();
  // В воскресенье обычно составляют следующую неделю.
  return toIsoDate(startOfWeek(weekdayIndex(today) === 6 ? addDays(today, 1) : today));
}

type DragData = LessonDragData | PaletteDragData;

export function WeekPage() {
  const [weekStart, setWeekStart] = useState(defaultWeek);
  const [groupChoice, setGroupChoice] = useState<number | null>(null);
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
  const slots = useCollection<TimeSlot>('/catalog/timeslots');
  const bells = useCollection<BellSchedule>('/catalog/bell-schedules');
  const disciplines = useCollection<Discipline>('/catalog/disciplines');
  const classrooms = useCollection<Classroom>('/catalog/classrooms');
  const teachers = useCollection<Teacher>('/teachers');
  const workload = useCollection<Workload>('/workload');
  const periods = useCollection<AcademicPeriod>('/catalog/academic-periods');
  const lessonTypes = useCollection<LessonType>('/catalog/lesson-types');

  const sortedGroups = useMemo(() => [...groups.rows].sort((a, b) => a.code.localeCompare(b.code, 'ru')), [groups.rows]);
  const groupId = groupChoice ?? sortedGroups[0]?.id;
  const group = sortedGroups.find((g) => g.id === groupId);

  const dates = useMemo(
    () => Array.from({ length: DAYS_IN_WEEK }, (_, i) => toIsoDate(addDays(fromIsoDate(weekStart), i))),
    [weekStart],
  );
  const today = toIsoDate(new Date());

  const week = useWeekData(dates, groupId, version);
  const groupLessons = useMemo(() => week.lessons.filter((l) => l.group_id === groupId), [week.lessons, groupId]);

  // У каждой даты своя сетка звонков: назначенная на день или основная. Поэтому сетка недели
  // строится по номерам пар, а клетка берёт слот из сетки своей даты.
  const defaultBellId = bells.rows.find((b) => b.is_default)?.id ?? bells.rows[0]?.id;
  const slotsOfBell = (bellId: number | null | undefined) =>
    slots.rows.filter((s) => s.bell_schedule_id === bellId).sort((a, b) => a.lesson_number - b.lesson_number);
  const slotsOn = (date: string) => slotsOfBell(week.bells[date] ?? defaultBellId);
  const slotAt = (date: string, lessonNumber: number) => slotsOn(date).find((s) => s.lesson_number === lessonNumber);
  const rows = dates.map(slotsOn).reduce((longest, list) => (list.length > longest.length ? list : longest), [] as TimeSlot[]);

  const maps = {
    slot: useMemo(() => byId(slots.rows), [slots.rows]),
    discipline: useMemo(() => byId(disciplines.rows), [disciplines.rows]),
    classroom: useMemo(() => byId(classrooms.rows), [classrooms.rows]),
    teacher: useMemo(() => byId(teachers.rows), [teachers.rows]),
    group: useMemo(() => byId(groups.rows), [groups.rows]),
    lessonType: useMemo(() => byId(lessonTypes.rows), [lessonTypes.rows]),
  };

  // ---- Конфликты аудиторий по всем группам ----
  const conflicts = useMemo(() => findRoomConflicts(week.lessons, maps.slot), [week.lessons, maps.slot]);
  const conflictIds = useMemo(() => new Set(conflicts.flatMap((c) => c.lessons.map((l) => l.id))), [conflicts]);

  // ---- Нагрузка группы на семестр, в который попадает неделя ----
  const period = periods.rows.find((p) => p.start_date <= dates[DAYS_IN_WEEK - 1] && p.end_date >= dates[0]);
  const groupWorkload = useMemo(
    () =>
      workload.rows
        .filter((w) => w.group_id === groupId && w.academic_period_id === period?.id)
        .sort((a, b) => (maps.discipline.get(a.discipline_id)?.name ?? '').localeCompare(maps.discipline.get(b.discipline_id)?.name ?? '', 'ru')),
    [workload.rows, groupId, period?.id, maps.discipline],
  );
  const { balances, isLoading: balancesLoading } = useBalances(groupWorkload, version);

  const weekCount = (w: Workload) =>
    groupLessons.filter((l) => l.discipline_id === w.discipline_id && week.teachers[l.id]?.some((t) => t.teacher_id === w.teacher_id))
      .length;

  const quickFill: QuickFillOption[] = groupWorkload.flatMap((w) => {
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

  const switchGroup = (id: number) => {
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
  const selectedLessonsCount = groupLessons.filter((l) => selectedDates.includes(l.date)).length;

  const copyDays = () => {
    const dayNames = selectedDates.map((d) => WEEKDAYS_SHORT[weekdayIndex(fromIsoDate(d))]).join(', ');
    const clip = buildClipboard(`${group?.code}, ${dayNames}`, selectedDates, groupLessons, week.teachers, maps.slot);
    setClipboard(clip);
    setNotice({ tone: 'info', text: `Скопировано ${clip.lessons.length} ${plural(clip.lessons.length, 'пара', 'пары', 'пар')}. Выберите день, с которого вставить, — можно в другой неделе или группе.` });
  };

  const paste = () =>
    run(async () => {
      if (!clipboard || groupId == null) return;
      const start = selectedDays[0];
      const result = await pasteClipboard(
        clipboard, groupId, dates.slice(start), groupLessons, onlyEmpty ? 'only-empty' : 'replace', maps.slot, slotAt,
      );
      setNotice(describeResult('Вставлено', result));
    });

  const clearDays = () =>
    run(async () => {
      const toRemove = groupLessons.filter((l) => selectedDates.includes(l.date));
      const result = await clearLessons(toRemove);
      setTarget(null);
      setNotice(describeResult('Удалено', result));
    });

  const copyWeekToNext = () =>
    run(async () => {
      if (groupId == null || !group) return;
      const clip = buildClipboard(`${group.code}, ${formatWeekRange(weekStart)}`, dates, groupLessons, week.teachers, maps.slot);
      const nextDates = dates.map((d) => toIsoDate(addDays(fromIsoDate(d), 7)));
      const [existing, nextBells] = await Promise.all([
        Promise.all(nextDates.map((d) => scheduleApi.day(d, groupId))).then((days) => days.flat()),
        Promise.all(nextDates.map((d) => scheduleApi.dayBell(d))),
      ]);
      const nextSlotAt = (date: string, lessonNumber: number) =>
        slotsOfBell(nextBells[nextDates.indexOf(date)] ?? defaultBellId).find((s) => s.lesson_number === lessonNumber);
      const result = await pasteClipboard(clip, groupId, nextDates, existing, 'only-empty', maps.slot, nextSlotAt);
      setTarget(null);
      setSelectedDays([]);
      setWeekStart(nextDates[0]);
      const { tone, text } = describeResult('Скопировано на следующую неделю', result);
      setNotice({ tone, text });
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
    if (!drag || !cell || groupId == null) return;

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
        const created = await placeFromWorkload(drag, groupId, cell.date, cell.slotId);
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
  const offGrid = groupLessons.filter((l) => !rowNumbers.has(maps.slot.get(l.timeslot_id)?.lesson_number ?? -1));
  const structureLoading = (groups.isLoading && !groups.rows.length) || (slots.isLoading && !slots.rows.length);
  const hasSelection = selectedDays.length > 0;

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
            <h1>Неделя {formatWeekRange(weekStart)}</h1>
            <p>
              {group ? `Расписание группы ${group.code}` : 'Расписание группы'}
              {groupLessons.length > 0 && `: ${groupLessons.length} ${plural(groupLessons.length, 'пара', 'пары', 'пар')} за неделю`}.
              Перетаскивайте пары из нагрузки в клетки и между днями — всё сохраняется сразу.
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
            {sortedGroups.length > 0 && groupId != null && (
              sortedGroups.length <= 6 ? (
                <Segmented
                  label="Группа"
                  value={groupId}
                  onChange={switchGroup}
                  options={sortedGroups.map((g) => ({ value: g.id, label: g.code }))}
                />
              ) : (
                <select className="select week-group-select" value={groupId} onChange={(e) => switchGroup(Number(e.target.value))} aria-label="Группа">
                  {sortedGroups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.code}
                    </option>
                  ))}
                </select>
              )
            )}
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

        <div className="page-body week-body">
          <section className="page-content">
            <div className={`day-bar ${hasSelection ? 'is-active' : ''}`} aria-live="polite">
              {!hasSelection ? (
                <>
                  <p className="day-bar-hint">
                    Отметьте дни в шапке, чтобы скопировать или очистить их. Shift + клик выбирает диапазон.
                    {clipboard && ` В буфере: ${clipboard.label}.`}
                  </p>
                  <Button size="sm" className="day-bar-reset" onClick={copyWeekToNext} disabled={busy || groupLessons.length === 0}>
                    Скопировать неделю на следующую
                  </Button>
                </>
              ) : (
                <>
                  <span className="day-bar-selection">
                    Выбрано: <b>{selectedDates.map((d) => WEEKDAYS_SHORT[weekdayIndex(fromIsoDate(d))]).join(', ')}</b>
                  </span>
                  <div className="day-bar-actions">
                    <Button size="sm" onClick={copyDays} disabled={busy}>
                      Скопировать
                    </Button>
                    <ConfirmDelete
                      onConfirm={clearDays}
                      label={selectedDays.length === 1 ? 'Очистить день' : 'Очистить дни'}
                      title={`Очистить ${selectedDays.length === 1 ? 'день' : 'дни'} у группы ${group?.code ?? ''}?`}
                      text={`Будут удалены все пары группы за ${selectedDates.map((d) => WEEKDAYS_SHORT[weekdayIndex(fromIsoDate(d))]).join(', ')}: ${selectedLessonsCount} ${plural(selectedLessonsCount, 'пара', 'пары', 'пар')}. Это действие нельзя отменить.`}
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
                <Notice>
                  Ещё {offGrid.length} зан. стоят в парах, которых нет в сетке недели. Их видно на странице «День».
                </Notice>
              </div>
            )}

            {structureLoading ? (
              <div className="sheet">
                <Skeleton rows={6} />
              </div>
            ) : sortedGroups.length === 0 || rows.length === 0 ? (
              <div className="sheet">
                <EmptyState title="Не хватает справочников">
                  Чтобы составлять расписание, добавьте группы и пары основной сетки звонков в разделе «Справочники».
                </EmptyState>
              </div>
            ) : (
              <WeekGrid
                dates={dates}
                today={today}
                slots={rows}
                slotAt={slotAt}
                lessons={groupLessons}
                teachers={week.teachers}
                disciplines={maps.discipline}
                classrooms={maps.classroom}
                lessonTypes={maps.lessonType}
                conflictIds={conflictIds}
                selectedDays={selectedDays}
                selectedLessonId={target?.kind === 'lesson' ? target.lesson.id : null}
                newCell={target?.kind === 'new' ? { date: target.date, slotId: target.timeslotId } : null}
                isLoading={week.isLoading || busy}
                onToggleDay={toggleDay}
                onOpenLesson={(lesson) => {
                  setShowConflicts(false);
                  setTarget({ kind: 'lesson', lesson });
                }}
                onOpenNew={(cell) => {
                  if (groupId == null) return;
                  setShowConflicts(false);
                  setTarget({ kind: 'new', groupId, timeslotId: cell.slotId, date: cell.date });
                }}
              />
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
                    const first = c.lessons.find((l) => l.group_id !== groupId) ?? c.lessons[0];
                    return (
                      <li key={`${c.date}-${c.classroomId}-${c.lessons[0].id}`}>
                        <button
                          type="button"
                          className="conflict-item"
                          onClick={() => {
                            const own = c.lessons.find((l) => l.group_id === groupId);
                            const pick = own ?? first;
                            setGroupChoice(pick.group_id);
                            setShowConflicts(false);
                            setTarget({ kind: 'lesson', lesson: pick });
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
              groupCode={group?.code}
              periodName={period?.name}
              rows={groupWorkload}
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
