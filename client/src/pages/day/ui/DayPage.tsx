import { useEffect, useMemo, useState } from 'react';
import { errorMessage } from '@/shared/api/http';
import { scheduleApi } from '@/shared/api/resource';
import type {
  ApiLesson,
  BellSchedule,
  Classroom,
  Discipline,
  Group,
  LessonTeacherDisplay,
  LessonType,
  Teacher,
  TimeSlot,
} from '@/shared/api/types';
import { byId, useCollection } from '@/shared/api/useCollection';
import { lessonName, teacherShortName } from '@/shared/config/labels';
import { lessonTypeShort, typeColors } from '@/shared/config/lessonTypes';
import { addDays, formatDayLong, fromIsoDate, hhmm, toIsoDate, weekdayIndex } from '@/shared/lib/date';
import { Button, EmptyState, Notice, Segmented, Skeleton } from '@/shared/ui';
import { LessonPanel, type LessonPanelTarget } from '@/widgets/lesson-panel';
import './DayPage.css';

function defaultDate(): string {
  const today = new Date();
  return toIsoDate(weekdayIndex(today) === 6 ? addDays(today, 1) : today);
}

function useDay(date: string, version: number) {
  const key = `${date}:${version}`;
  const [state, setState] = useState<{
    key: string;
    ownBellId: number | null;
    lessons: ApiLesson[];
    teachers: Record<number, LessonTeacherDisplay[]>;
    error: string | null;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [ownBellId, lessons] = await Promise.all([scheduleApi.dayBell(date), scheduleApi.day(date)]);
        const lists = await Promise.all(lessons.map((l) => scheduleApi.lessonTeachers(l.id)));
        if (!cancelled) {
          const teachers = Object.fromEntries(lessons.map((l, i) => [l.id, lists[i]]));
          setState({ key, ownBellId, lessons, teachers, error: null });
        }
      } catch (e) {
        if (!cancelled) setState({ key, ownBellId: null, lessons: [], teachers: {}, error: errorMessage(e) });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [key, date]);

  const ready = state?.key === key;
  return {
    /** Сетка, назначенная именно на эту дату (null — основная). */
    ownBellId: ready ? (state?.ownBellId ?? null) : null,
    lessons: state?.lessons ?? [],
    teachers: state?.teachers ?? {},
    isLoading: !ready,
    error: ready ? (state?.error ?? null) : null,
  };
}

function teacherLine(list: LessonTeacherDisplay[] | undefined) {
  if (!list?.length) return null;
  return list.map(teacherShortName).join(', ');
}

export function DayPage() {
  const [date, setDate] = useState(defaultDate);
  const [version, setVersion] = useState(0);
  const [bellError, setBellError] = useState<string | null>(null);
  const [target, setTarget] = useState<LessonPanelTarget | null>(null);

  const groups = useCollection<Group>('/catalog/student-groups');
  const slots = useCollection<TimeSlot>('/catalog/timeslots');
  const bells = useCollection<BellSchedule>('/catalog/bell-schedules');
  const disciplines = useCollection<Discipline>('/catalog/disciplines');
  const classrooms = useCollection<Classroom>('/catalog/classrooms');
  const teachers = useCollection<Teacher>('/teachers');
  const lessonTypes = useCollection<LessonType>('/catalog/lesson-types');
  const day = useDay(date, version);

  // Сервер отдаёт занятия только из сетки этой даты: назначенной на день или основной.
  const defaultBellId = bells.rows.find((b) => b.is_default)?.id;
  const bellId = day.ownBellId ?? defaultBellId;
  const rows = useMemo(
    () => slots.rows.filter((s) => s.bell_schedule_id === bellId).sort((a, b) => a.lesson_number - b.lesson_number),
    [slots.rows, bellId],
  );
  const columns = useMemo(() => [...groups.rows].sort((a, b) => a.code.localeCompare(b.code, 'ru')), [groups.rows]);
  const disciplineById = useMemo(() => byId(disciplines.rows), [disciplines.rows]);
  const classroomById = useMemo(() => byId(classrooms.rows), [classrooms.rows]);
  const typeById = useMemo(() => byId(lessonTypes.rows), [lessonTypes.rows]);

  const lessonsAt = (groupId: number, slotId: number) =>
    day.lessons
      .filter((l) => l.group_id === groupId && l.timeslot_id === slotId)
      .sort((a, b) => (a.subgroup ?? 0) - (b.subgroup ?? 0));

  const shift = (days: number) => {
    setTarget(null);
    setDate(toIsoDate(addDays(fromIsoDate(date), days)));
  };

  const isLoadingStructure = (groups.isLoading && !groups.rows.length) || (slots.isLoading && !slots.rows.length);
  const refresh = () => setVersion((v) => v + 1);

  const changeBell = async (id: number) => {
    setTarget(null);
    setBellError(null);
    try {
      await scheduleApi.setDayBell(date, id === defaultBellId ? null : id, day.ownBellId != null);
    } catch (e) {
      setBellError(errorMessage(e));
    }
    refresh();
  };
  const totalLessons = day.lessons.length;

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>{formatDayLong(date)}</h1>
          <p>
            Занятия всех групп на выбранную дату. Сервер проверяет пересечения: группу или преподавателя нельзя
            поставить на две пары одновременно.
          </p>
        </div>
        <div className="page-header-actions">
          <div className="day-nav">
            <Button variant="secondary" onClick={() => shift(-1)} aria-label="Предыдущий день">
              <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                <path d="M9 2L4 7l5 5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </Button>
            <input
              className="input day-date"
              type="date"
              value={date}
              onChange={(e) => e.target.value && setDate(e.target.value)}
              aria-label="Дата"
            />
            <Button variant="secondary" onClick={() => shift(1)} aria-label="Следующий день">
              <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                <path d="M5 2l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </Button>
            <Button variant="ghost" onClick={() => setDate(defaultDate())}>
              Сегодня
            </Button>
          </div>
          {bells.rows.length > 1 && bellId != null && (
            <Segmented
              label="Сетка звонков"
              value={bellId}
              onChange={changeBell}
              options={bells.rows.map((b) => ({ value: b.id, label: b.name }))}
            />
          )}
        </div>
      </header>

      <div className="page-body">
        <section className="page-content">
          {day.error && (
            <div className="day-notice">
              <Notice tone="error" action={<Button size="sm" onClick={refresh}>Повторить</Button>}>
                Не удалось загрузить занятия. {day.error}
              </Notice>
            </div>
          )}
          {bellError && (
            <div className="day-notice">
              <Notice tone="error">Не удалось сменить сетку звонков. {bellError}</Notice>
            </div>
          )}

          {isLoadingStructure ? (
            <div className="sheet">
              <Skeleton rows={6} />
            </div>
          ) : columns.length === 0 || rows.length === 0 ? (
            <div className="sheet">
              <EmptyState title="Не хватает справочников">
                Чтобы составлять расписание, добавьте группы и пары в сетку звонков в разделе «Справочники».
              </EmptyState>
            </div>
          ) : (
            <div className="board-scroll">
              <div
                className={`board day-board ${day.isLoading ? 'is-loading' : ''}`}
                style={{ gridTemplateColumns: `var(--time-col) repeat(${columns.length}, minmax(170px, 1fr))` }}
                aria-busy={day.isLoading}
              >
                <div className="wb-corner" aria-hidden="true">
                  Пара
                </div>
                {columns.map((g) => (
                  <div key={g.id} className="day-group">
                    {g.code}
                  </div>
                ))}

                {rows.map((slot) => (
                  <div key={slot.id} className="wb-row">
                    <div className="wb-time">
                      <span className="wb-pair">{slot.lesson_number}</span>
                      <span className="wb-clock">{hhmm(slot.start_time)}</span>
                      <span className="wb-clock">{hhmm(slot.end_time)}</span>
                    </div>
                    {columns.map((g) => {
                      const here = lessonsAt(g.id, slot.id);
                      return (
                        <div key={g.id} className="day-cell">
                          {here.map((l) => {
                            const name = lessonName(l, disciplineById);
                            const room = l.classroom_id ? classroomById.get(l.classroom_id)?.name : null;
                            const teacher = teacherLine(day.teachers[l.id]);
                            const type = typeById.get(l.lesson_type_id);
                            const isCurrent = target?.kind === 'lesson' && target.lesson.id === l.id;
                            return (
                              <button
                                key={l.id}
                                type="button"
                                className={`slip day-slip ${isCurrent ? 'is-selected' : ''}`}
                                style={typeColors(type)}
                                onClick={() => setTarget({ kind: 'lesson', lesson: l })}
                                aria-label={`${g.code}, ${slot.lesson_number} пара: ${name}, ${type?.name ?? ''}`}
                              >
                                <span className="slip-content">
                                  <span className="slip-title">{name}</span>
                                  <span className="slip-meta">
                                    <span className="slip-type">{lessonTypeShort(type)}</span>
                                    {room && <span>ауд. {room}</span>}
                                    {l.subgroup && <span>подгр. {l.subgroup}</span>}
                                  </span>
                                  {teacher ? (
                                    <span className="slip-teacher">{teacher}</span>
                                  ) : (
                                    <span className="slip-teacher slip-warn">Без преподавателя</span>
                                  )}
                                </span>
                              </button>
                            );
                          })}
                          {(here.length === 0 || here.every((l) => l.subgroup != null)) && (
                            <button
                              type="button"
                              className={`slip is-empty day-add ${here.length ? 'is-compact' : ''} ${
                                target?.kind === 'new' && target.groupId === g.id && target.timeslotId === slot.id ? 'is-selected' : ''
                              }`}
                              onClick={() => setTarget({ kind: 'new', groupId: g.id, timeslotId: slot.id, date })}
                              aria-label={`${g.code}, ${slot.lesson_number} пара: поставить занятие`}
                            >
                              <span className="slip-empty-label">{here.length ? 'Ещё подгруппа' : 'Поставить пару'}</span>
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          )}

          {!day.isLoading && !day.error && totalLessons === 0 && columns.length > 0 && rows.length > 0 && (
            <p className="day-empty-hint">На эту дату занятий нет. Нажмите на клетку, чтобы поставить пару.</p>
          )}
        </section>

        {target && (
          <LessonPanel
            key={target.kind === 'lesson' ? `l${target.lesson.id}` : `n${target.groupId}-${target.timeslotId}-${target.date}`}
            target={target}
            lookups={{
              groups: columns,
              slots: rows,
              disciplines: [...disciplines.rows].sort((a, b) => a.name.localeCompare(b.name, 'ru')),
              classrooms: [...classrooms.rows].sort((a, b) => a.name.localeCompare(b.name, 'ru', { numeric: true })),
              teachers: [...teachers.rows].sort((a, b) => a.last_name.localeCompare(b.last_name, 'ru')),
              lessonTypes: lessonTypes.rows,
            }}
            onClose={() => setTarget(null)}
            onChanged={refresh}
          />
        )}
      </div>
    </div>
  );
}
