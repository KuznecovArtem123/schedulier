import { useState, type ReactNode } from 'react';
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
import type { LessonType } from '@/shared/api/types';
import { typeColors } from '@/shared/config/lessonTypes';
import { SlipBody, type CellDropData, type LessonDragData } from './WeekGrid';
import type { PaletteDragData } from './WorkloadPalette';

export type DragData = LessonDragData | PaletteDragData;

interface WeekDndProps {
  lessonTypes: Map<number, LessonType>;
  onDrop: (drag: DragData, cell: CellDropData) => void;
  children: ReactNode;
}

/** Перетаскивание пар и строк нагрузки в клетки сетки. */
export function WeekDnd({ lessonTypes, onDrop, children }: WeekDndProps) {
  const [dragging, setDragging] = useState<DragData | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 5 } }),
  );

  const onDragStart = (e: DragStartEvent) => setDragging((e.active.data.current as DragData) ?? null);

  const onDragEnd = (e: DragEndEvent) => {
    setDragging(null);
    const drag = e.active.data.current as DragData | undefined;
    const cell = e.over?.data.current as CellDropData | undefined;
    if (drag && cell) onDrop(drag, cell);
  };

  const type = dragging
    ? lessonTypes.get(dragging.kind === 'lesson' ? dragging.lesson.lesson_type_id : dragging.lesson_type_id)
    : undefined;

  return (
    <DndContext sensors={sensors} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setDragging(null)}>
      {children}
      <DragOverlay dropAnimation={null}>
        {dragging ? (
          <div className="slip drag-overlay" style={typeColors(type)}>
            <SlipBody name={dragging.label} type={type} />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
