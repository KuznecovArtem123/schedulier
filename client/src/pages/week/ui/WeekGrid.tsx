import type { ReactNode } from 'react';
import { useDraggable, useDroppable } from '@dnd-kit/core';
import type { ApiLesson, Classroom, Discipline, LessonTeacherDisplay, TimeSlot } from '@/shared/api/types';
import { LESSON_TYPE_LABEL, LESSON_TYPE_SHORT, typeColors } from '@/shared/config/lessonTypes';
import { WEEKDAYS, WEEKDAYS_SHORT, formatDayShort, fromIsoDate, hhmm, weekdayIndex } from '@/shared/lib/date';
import { teacherDisplay } from '@/widgets/lesson-panel';

export interface LessonDragData {
  kind: 'lesson';
  lesson: ApiLesson;
  label: string;
}

export interface CellDropData {
  date: string;
  slotId: number;
}

interface SlipProps {
  lesson: ApiLesson;
  name: string;
  room: string | null | undefined;
  teacher: string | null;
  isSelected: boolean;
  hasConflict: boolean;
  label: string;
  onOpen: () => void;
}

export function SlipBody({ name, type, room, subgroup, teacher }: {
  name: string;
  type: ApiLesson['lesson_type'];
  room?: string | null;
  subgroup?: number | null;
  teacher?: string | null;
}) {
  return (
    <span className="slip-content">
      <span className="slip-title">{name}</span>
      <span className="slip-meta">
        <span className="slip-type">{LESSON_TYPE_SHORT[type]}</span>
        {room && <span>ауд. {room}</span>}
        {subgroup && <span>подгр. {subgroup}</span>}
      </span>
      {teacher === undefined ? null : teacher ? (
        <span className="slip-teacher">{teacher}</span>
      ) : (
        <span className="slip-teacher slip-warn">Без преподавателя</span>
      )}
    </span>
  );
}

function LessonSlip({ lesson, name, room, teacher, isSelected, hasConflict, label, onOpen }: SlipProps) {
  const data: LessonDragData = { kind: 'lesson', lesson, label: name };
  const { listeners, setNodeRef, isDragging } = useDraggable({ id: `lesson-${lesson.id}`, data });

  return (
    <button
      ref={setNodeRef}
      type="button"
      {...listeners}
      onClick={onOpen}
      className={`slip day-slip draggable ${isSelected ? 'is-selected' : ''} ${hasConflict ? 'has-conflict' : ''}`}
      style={{ ...typeColors(lesson.lesson_type), opacity: isDragging ? 0.35 : 1 }}
      aria-label={label}
    >
      <SlipBody name={name} type={lesson.lesson_type} room={room} subgroup={lesson.subgroup} teacher={teacher} />
      {hasConflict && <span className="slip-flag" aria-hidden="true" />}
    </button>
  );
}

function Cell({ date, slotId, isColSelected, children }: CellDropData & { isColSelected: boolean; children: ReactNode }) {
  const data: CellDropData = { date, slotId };
  const { isOver, setNodeRef } = useDroppable({ id: `cell-${date}-${slotId}`, data });
  return (
    <div ref={setNodeRef} className={`day-cell week-cell ${isOver ? 'is-drag-over' : ''} ${isColSelected ? 'is-col-selected' : ''}`}>
      {children}
    </div>
  );
}

interface WeekGridProps {
  dates: string[];
  today: string;
  slots: TimeSlot[];
  lessons: ApiLesson[];
  teachers: Record<number, LessonTeacherDisplay[]>;
  disciplines: Map<number, Discipline>;
  classrooms: Map<number, Classroom>;
  conflictIds: Set<number>;
  selectedDays: number[];
  selectedLessonId: number | null;
  newCell: CellDropData | null;
  isLoading: boolean;
  onToggleDay: (index: number, range: boolean) => void;
  onOpenLesson: (lesson: ApiLesson) => void;
  onOpenNew: (cell: CellDropData) => void;
}

export function lessonName(l: ApiLesson, disciplines: Map<number, Discipline>) {
  return l.display_name || (l.discipline_id != null ? disciplines.get(l.discipline_id)?.name : undefined) || 'Занятие';
}

export function WeekGrid({
  dates,
  today,
  slots,
  lessons,
  teachers,
  disciplines,
  classrooms,
  conflictIds,
  selectedDays,
  selectedLessonId,
  newCell,
  isLoading,
  onToggleDay,
  onOpenLesson,
  onOpenNew,
}: WeekGridProps) {
  const at = (date: string, slotId: number) =>
    lessons.filter((l) => l.date === date && l.timeslot_id === slotId).sort((a, b) => (a.subgroup ?? 0) - (b.subgroup ?? 0));

  return (
    <div className="board-scroll">
      <div
        className={`board week-board ${isLoading ? 'is-loading' : ''}`}
        style={{ gridTemplateColumns: `var(--time-col) repeat(${dates.length}, minmax(150px, 1fr))` }}
        aria-busy={isLoading}
        aria-label="Расписание группы на неделю"
      >
        <div className="wb-corner" aria-hidden="true">
          Пара
        </div>

        {dates.map((date, i) => {
          const wd = weekdayIndex(fromIsoDate(date));
          const isSelected = selectedDays.includes(i);
          return (
            <button
              key={date}
              type="button"
              onClick={(e) => onToggleDay(i, e.shiftKey)}
              className={`wb-day ${isSelected ? 'is-day-selected' : ''} ${date === today ? 'is-today' : ''}`}
              aria-pressed={isSelected}
              title="Выбрать день для копирования или очистки. Shift — выбрать диапазон"
            >
              <span className="wb-day-text">
                <span className="wb-day-full">{WEEKDAYS[wd]}</span>
                <span className="wb-day-short">{WEEKDAYS_SHORT[wd]}</span>
                <span className="wb-day-date">{date === today ? 'сегодня' : formatDayShort(date)}</span>
              </span>
              <span className="wb-day-mark" aria-hidden="true" />
            </button>
          );
        })}

        {slots.map((slot) => (
          <div key={slot.id} className="wb-row">
            <div className="wb-time">
              <span className="wb-pair">{slot.lesson_number}</span>
              <span className="wb-clock">{hhmm(slot.start_time)}</span>
              <span className="wb-clock">{hhmm(slot.end_time)}</span>
            </div>

            {dates.map((date, i) => {
              const here = at(date, slot.id);
              const canAdd = here.length === 0 || here.every((l) => l.subgroup != null);
              const isNew = newCell?.date === date && newCell.slotId === slot.id;
              return (
                <Cell key={date} date={date} slotId={slot.id} isColSelected={selectedDays.includes(i)}>
                  {here.map((l) => {
                    const name = lessonName(l, disciplines);
                    const list = teachers[l.id];
                    const teacher = list === undefined ? null : list.length ? list.map(teacherDisplay).join(', ') : null;
                    return (
                      <LessonSlip
                        key={l.id}
                        lesson={l}
                        name={name}
                        room={l.classroom_id != null ? classrooms.get(l.classroom_id)?.name : null}
                        teacher={teacher}
                        isSelected={selectedLessonId === l.id}
                        hasConflict={conflictIds.has(l.id)}
                        label={`${WEEKDAYS[weekdayIndex(fromIsoDate(date))]}, ${slot.lesson_number} пара: ${name}, ${LESSON_TYPE_LABEL[l.lesson_type]}`}
                        onOpen={() => onOpenLesson(l)}
                      />
                    );
                  })}
                  {canAdd && (
                    <button
                      type="button"
                      className={`slip is-empty day-add ${here.length ? 'is-compact' : ''} ${isNew ? 'is-selected' : ''}`}
                      onClick={() => onOpenNew({ date, slotId: slot.id })}
                      aria-label={`${WEEKDAYS[weekdayIndex(fromIsoDate(date))]}, ${slot.lesson_number} пара: поставить занятие`}
                    >
                      <span className="slip-empty-label">{here.length ? 'Ещё подгруппа' : 'Окно'}</span>
                    </button>
                  )}
                </Cell>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
