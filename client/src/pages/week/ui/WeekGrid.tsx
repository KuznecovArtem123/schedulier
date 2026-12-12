import type { ReactNode } from 'react';
import { useDraggable, useDroppable } from '@dnd-kit/core';
import type { ApiLesson, Classroom, Discipline, LessonTeacherDisplay, LessonType, TimeSlot } from '@/shared/api/types';
import { lessonTypeShort, typeColors } from '@/shared/config/lessonTypes';
import { WEEKDAYS, WEEKDAYS_SHORT, formatDayShort, fromIsoDate, hhmm, weekdayIndex } from '@/shared/lib/date';
import { classroomCapacity, lessonName, teacherShortName } from '@/shared/config/labels';

export interface LessonDragData {
  kind: 'lesson';
  lesson: ApiLesson;
  label: string;
}

export interface CellDropData {
  groupId: number;
  date: string;
  slotId: number;
}

interface SlipProps {
  lesson: ApiLesson;
  type: LessonType | undefined;
  name: string;
  room: Classroom | undefined;
  teacher: string | null;
  isSelected: boolean;
  hasConflict: boolean;
  label: string;
  onOpen: () => void;
}

export function SlipBody({ name, type, room, subgroup, teacher }: {
  name: string;
  type: LessonType | undefined;
  room?: Classroom;
  subgroup?: number | null;
  teacher?: string | null;
}) {
  return (
    <span className="slip-content">
      <span className="slip-title">{name}</span>
      <span className="slip-meta">
        <span className="slip-type">{lessonTypeShort(type)}</span>
        {room && <span>ауд. {room.name}</span>}
        {subgroup && <span>подгр. {subgroup}</span>}
        {room && <span className="slip-room">{classroomCapacity(room)}</span>}
      </span>
      {teacher === undefined ? null : teacher ? (
        <span className="slip-teacher">{teacher}</span>
      ) : (
        <span className="slip-teacher slip-warn">Без преподавателя</span>
      )}
    </span>
  );
}

function LessonSlip({ lesson, type, name, room, teacher, isSelected, hasConflict, label, onOpen }: SlipProps) {
  const data: LessonDragData = { kind: 'lesson', lesson, label: name };
  const { listeners, setNodeRef, isDragging } = useDraggable({ id: `lesson-${lesson.id}`, data });

  return (
    <button
      ref={setNodeRef}
      type="button"
      {...listeners}
      onClick={onOpen}
      className={`slip day-slip draggable ${isSelected ? 'is-selected' : ''} ${hasConflict ? 'has-conflict' : ''}`}
      style={{ ...typeColors(type), opacity: isDragging ? 0.35 : 1 }}
      aria-label={label}
    >
      <SlipBody name={name} type={type} room={room} subgroup={lesson.subgroup} teacher={teacher} />
      {hasConflict && <span className="slip-flag" aria-hidden="true" />}
    </button>
  );
}

function Cell({ groupId, date, slotId, isColSelected, children }: CellDropData & { isColSelected: boolean; children: ReactNode }) {
  const data: CellDropData = { groupId, date, slotId };
  const { isOver, setNodeRef } = useDroppable({ id: `cell-${groupId}-${date}-${slotId}`, data });
  return (
    <div ref={setNodeRef} className={`day-cell week-cell ${isOver ? 'is-drag-over' : ''} ${isColSelected ? 'is-col-selected' : ''}`}>
      {children}
    </div>
  );
}

interface WeekGridProps {
  groupId: number;
  groupCode: string;
  dates: string[];
  today: string;
  /** Строки сетки — пары самой длинной сетки звонков недели. */
  slots: TimeSlot[];
  /** Слот пары с этим номером в сетке звонков конкретной даты. */
  slotAt: (date: string, lessonNumber: number) => TimeSlot | undefined;
  lessons: ApiLesson[];
  teachers: Record<number, LessonTeacherDisplay[]>;
  disciplines: Map<number, Discipline>;
  classrooms: Map<number, Classroom>;
  lessonTypes: Map<number, LessonType>;
  conflictIds: Set<number>;
  selectedDays: number[];
  selectedLessonId: number | null;
  newCell: CellDropData | null;
  isLoading: boolean;
  onToggleDay: (index: number, range: boolean) => void;
  onOpenLesson: (lesson: ApiLesson) => void;
  onOpenNew: (cell: CellDropData) => void;
}

export function WeekGrid({
  groupId,
  groupCode,
  dates,
  today,
  slots,
  slotAt,
  lessons,
  teachers,
  disciplines,
  classrooms,
  lessonTypes,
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
        aria-label={`Расписание группы ${groupCode} на неделю`}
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
              // У даты может быть своя сетка звонков: берём её слот с тем же номером пары.
              const cellSlot = slotAt(date, slot.lesson_number);
              if (!cellSlot) return <div key={date} className="day-cell week-cell" />;
              const here = at(date, cellSlot.id);
              const canAdd = here.length === 0 || here.every((l) => l.subgroup != null);
              const isNew = newCell?.groupId === groupId && newCell.date === date && newCell.slotId === cellSlot.id;
              return (
                <Cell key={date} groupId={groupId} date={date} slotId={cellSlot.id} isColSelected={selectedDays.includes(i)}>
                  {here.map((l) => {
                    const name = lessonName(l, disciplines);
                    const list = teachers[l.id];
                    const type = lessonTypes.get(l.lesson_type_id);
                    const teacher = list === undefined ? null : list.length ? list.map(teacherShortName).join(', ') : null;
                    const room = l.classroom_id != null ? classrooms.get(l.classroom_id) : undefined;
                    return (
                      <LessonSlip
                        key={l.id}
                        lesson={l}
                        type={type}
                        name={name}
                        room={room}
                        teacher={teacher}
                        isSelected={selectedLessonId === l.id}
                        hasConflict={conflictIds.has(l.id)}
                        label={`${WEEKDAYS[weekdayIndex(fromIsoDate(date))]}, ${slot.lesson_number} пара: ${name}, ${type?.name ?? ''}${room ? `, аудитория ${room.name}, ${classroomCapacity(room)}` : ''}`}
                        onOpen={() => onOpenLesson(l)}
                      />
                    );
                  })}
                  {canAdd && (
                    <button
                      type="button"
                      className={`slip is-empty day-add ${here.length ? 'is-compact' : ''} ${isNew ? 'is-selected' : ''}`}
                      onClick={() => onOpenNew({ groupId, date, slotId: cellSlot.id })}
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
