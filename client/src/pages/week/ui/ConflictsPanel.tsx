import type { Classroom, Discipline, Group, Teacher, TimeSlot } from '@/shared/api/types';
import { classroomCapacity, lessonName, teacherShortName } from '@/shared/config/labels';
import { formatDayLong, hhmm } from '@/shared/lib/date';
import { plural } from '@/shared/lib/plural';
import { EmptyState, SidePanel } from '@/shared/ui';
import type { Conflict } from '../model/conflicts';

interface ConflictsPanelProps {
  conflicts: Conflict[];
  resolved: Set<string>;
  slots: Map<number, TimeSlot>;
  classrooms: Map<number, Classroom>;
  teachers: Map<number, Teacher>;
  groups: Map<number, Group>;
  disciplines: Map<number, Discipline>;
  onToggle: (key: string) => void;
  onOpen: (conflict: Conflict) => void;
  onClose: () => void;
}

export function ConflictsPanel(props: ConflictsPanelProps) {
  const { conflicts, resolved, onClose } = props;
  const open = conflicts.filter((c) => !resolved.has(c.key));
  const done = conflicts.filter((c) => resolved.has(c.key));

  return (
    <SidePanel
      title="Конфликты"
      subtitle={open.length ? `Нерешённых на этой неделе: ${open.length}` : 'Нерешённых конфликтов нет'}
      onClose={onClose}
    >
      {conflicts.length === 0 ? (
        <EmptyState title="Всё сходится">
          Аудитории и преподаватели на этой неделе не пересекаются, во всех аудиториях хватает мест. Пересечения групп сервер не допускает.
        </EmptyState>
      ) : (
        <>
          {open.length > 0 ? (
            <ConflictList {...props} items={open} />
          ) : (
            <p className="conflict-all-done">Все конфликты недели отмечены как решённые.</p>
          )}
          {done.length > 0 && (
            <section className="conflict-done">
              <h3>Решённые</h3>
              <ConflictList {...props} items={done} />
            </section>
          )}
        </>
      )}
    </SidePanel>
  );
}

function ConflictList({ items, resolved, slots, classrooms, teachers, groups, disciplines, onToggle, onOpen }: ConflictsPanelProps & { items: Conflict[] }) {
  return (
    <ul className="conflict-list">
      {items.map((c) => {
        const slot = slots.get(c.lessons[0].timeslot_id);
        const room = c.kind === 'teacher' ? undefined : classrooms.get(c.classroomId);
        const isResolved = resolved.has(c.key);
        const what = c.kind === 'teacher'
          ? `Преподаватель ${teachers.get(c.teacherId) ? teacherShortName(teachers.get(c.teacherId)!) : 'занят'} ведёт две пары`
          : c.kind === 'room'
            ? `Аудитория ${room?.name} занята дважды`
            : `В аудитории ${room?.name} не хватает мест`;
        return (
          <li key={c.key} className={`conflict ${isResolved ? 'is-resolved' : ''}`}>
            <label className="conflict-check" title={isResolved ? 'Вернуть в нерешённые' : 'Отметить как решённый'}>
              <input type="checkbox" checked={isResolved} onChange={() => onToggle(c.key)} aria-label={`Решён: ${what}`} />
            </label>
            <button type="button" className="conflict-item" onClick={() => onOpen(c)}>
              <span className="conflict-where">
                {formatDayLong(c.date)}, {slot?.lesson_number} пара, {slot && hhmm(slot.start_time)}
              </span>
              <span className="conflict-what">
                {what}
                {room && <span className="conflict-room">, {classroomCapacity(room)}</span>}
              </span>
              {c.lessons.map((l) => (
                <span key={l.id} className="conflict-reason">
                  {groups.get(l.group_id)?.code}: {lessonName(l, disciplines)}
                  {c.kind === 'seats' && `, в группе ${c.groupSize} ${plural(c.groupSize, 'человек', 'человека', 'человек')}`}
                </span>
              ))}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
