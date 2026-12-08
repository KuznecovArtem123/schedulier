import type { Classroom, Discipline, Group, TimeSlot } from '@/shared/api/types';
import { lessonName } from '@/shared/config/labels';
import { formatDayLong, hhmm } from '@/shared/lib/date';
import { EmptyState, SidePanel } from '@/shared/ui';
import type { RoomConflict } from '../model/conflicts';

interface ConflictsPanelProps {
  conflicts: RoomConflict[];
  slots: Map<number, TimeSlot>;
  classrooms: Map<number, Classroom>;
  groups: Map<number, Group>;
  disciplines: Map<number, Discipline>;
  onOpen: (conflict: RoomConflict) => void;
  onClose: () => void;
}

export function ConflictsPanel({ conflicts, slots, classrooms, groups, disciplines, onOpen, onClose }: ConflictsPanelProps) {
  return (
    <SidePanel
      title="Конфликты аудиторий"
      subtitle={conflicts.length ? `На этой неделе: ${conflicts.length}` : 'Ни одна аудитория не занята дважды'}
      onClose={onClose}
    >
      {conflicts.length === 0 ? (
        <EmptyState title="Всё сходится">
          Пересечения групп и преподавателей сервер не допускает, а аудитории на этой неделе не пересекаются.
        </EmptyState>
      ) : (
        <ul className="conflict-list">
          {conflicts.map((c) => {
            const slot = slots.get(c.lessons[0].timeslot_id);
            return (
              <li key={`${c.date}-${c.classroomId}-${c.lessons[0].id}`}>
                <button type="button" className="conflict-item" onClick={() => onOpen(c)}>
                  <span className="conflict-where">
                    {formatDayLong(c.date)}, {slot?.lesson_number} пара, {slot && hhmm(slot.start_time)}
                  </span>
                  <span className="conflict-what">Аудитория {classrooms.get(c.classroomId)?.name}</span>
                  {c.lessons.map((l) => (
                    <span key={l.id} className="conflict-reason">
                      {groups.get(l.group_id)?.code}: {lessonName(l, disciplines)}
                    </span>
                  ))}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </SidePanel>
  );
}
