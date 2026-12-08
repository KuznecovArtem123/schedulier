import { useDraggable } from '@dnd-kit/core';
import type { Discipline, LessonType, Teacher, Workload, WorkloadBalance } from '@/shared/api/types';
import { teacherShortName } from '@/shared/config/labels';
import { lessonTypeShort, typeColors } from '@/shared/config/lessonTypes';
import { Link } from '@/shared/lib/router';
import { EmptyState, Meter, Skeleton } from '@/shared/ui';
import { plural } from '../model/weekOps';

export interface PaletteDragData {
  kind: 'workload';
  workload_id: number;
  discipline_id: number;
  teacher_id: number;
  lesson_type_id: number;
  label: string;
}

function TypeChip({ data, type, remaining }: { data: PaletteDragData; type: LessonType; remaining: number }) {
  const { listeners, setNodeRef, isDragging } = useDraggable({
    id: `wl-${data.workload_id}-${data.lesson_type_id}`,
    data,
  });
  return (
    <button
      ref={setNodeRef}
      type="button"
      {...listeners}
      className={`palette-chip ${remaining <= 0 ? 'is-done' : ''} ${isDragging ? 'is-dragging' : ''}`}
      style={typeColors(type)}
      title="Перетащите в клетку сетки"
      aria-label={`${data.label}, ${lessonTypeShort(type)}: осталось ${remaining} ч. Перетащите в сетку`}
    >
      <span className="slip-type">{lessonTypeShort(type)}</span>
      <span>{remaining > 0 ? `${remaining} ч` : 'готово'}</span>
    </button>
  );
}

interface WorkloadPaletteProps {
  groupCode: string | undefined;
  periodName: string | undefined;
  rows: Workload[];
  balances: Record<number, WorkloadBalance>;
  disciplines: Map<number, Discipline>;
  teachers: Map<number, Teacher>;
  lessonTypes: LessonType[];
  /** Сколько пар этой строки стоит на показанной неделе. */
  weekCount: (w: Workload) => number;
  isLoading: boolean;
}

export function WorkloadPalette({
  groupCode,
  periodName,
  rows,
  balances,
  disciplines,
  teachers,
  lessonTypes,
  weekCount,
  isLoading,
}: WorkloadPaletteProps) {
  return (
    <aside className="palette" aria-label="Нагрузка группы">
      <header className="palette-head">
        <h2>Нагрузка {groupCode}</h2>
        <p className="muted">
          {periodName ? `${periodName}. ` : ''}Перетащите вид занятия в клетку, чтобы поставить пару.
        </p>
      </header>

      {isLoading && rows.length === 0 ? (
        <Skeleton rows={4} />
      ) : !periodName ? (
        <EmptyState title="Нет учебного периода">
          Эта неделя не попадает ни в один семестр. Добавьте период в справочниках.
        </EmptyState>
      ) : rows.length === 0 ? (
        <EmptyState title="Нагрузка не распределена" action={<Link to="/workload">Открыть нагрузку</Link>}>
          Для группы в этом семестре нет строк нагрузки. Пары можно ставить и вручную — кликом по клетке.
        </EmptyState>
      ) : (
        <ul className="palette-list">
          {rows.map((w) => {
            const b = balances[w.id];
            const discipline = disciplines.get(w.discipline_id)?.name ?? 'Дисциплина';
            const teacher = teachers.get(w.teacher_id);
            const label = `${discipline}, ${teacher ? teacherShortName(teacher) : ''}`;
            const count = weekCount(w);
            return (
              <li key={w.id} className="palette-row">
                <div className="palette-row-head">
                  <span className="palette-title">{discipline}</span>
                  <span className="palette-meta">
                    {teacher ? teacherShortName(teacher) : '—'}
                    {count > 0 && `, на неделе ${count} ${plural(count, 'пара', 'пары', 'пар')}`}
                  </span>
                </div>
                {b && (
                  <>
                    <Meter value={b.completed_total} max={b.planned_total} label={`${discipline}: проведено`} size="sm" />
                    <div className="palette-chips">
                      {lessonTypes
                        .filter((t) => (b.planned_hours[t.code] ?? 0) > 0)
                        .map((t) => (
                          <TypeChip
                            key={t.id}
                            type={t}
                            remaining={b.remaining_hours[t.code] ?? 0}
                            data={{
                              kind: 'workload',
                              workload_id: w.id,
                              discipline_id: w.discipline_id,
                              teacher_id: w.teacher_id,
                              lesson_type_id: t.id,
                              label,
                            }}
                          />
                        ))}
                    </div>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </aside>
  );
}
