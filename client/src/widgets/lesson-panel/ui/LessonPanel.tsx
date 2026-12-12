import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { errorMessage } from '@/shared/api/http';
import { queryKeys, useInvalidateSchedule } from '@/shared/api/queryClient';
import { resource, scheduleApi } from '@/shared/api/resource';
import type {
  ApiLesson,
  Classroom,
  Discipline,
  Group,
  LessonType,
  Teacher,
  TeacherDiscipline,
  TeacherLesson,
  TimeSlot,
} from '@/shared/api/types';
import { classroomCapacity, roomTooSmall, teacherShortName } from '@/shared/config/labels';
import { formatDayLong, hhmm } from '@/shared/lib/date';
import { plural } from '@/shared/lib/plural';
import { FALLBACK_HINT, teachersForDiscipline } from '@/shared/lib/teachers';
import { Button, ConfirmDelete, Field, Notice, SidePanel } from '@/shared/ui';
import { deleteLesson } from '../model/deleteLesson';
import './LessonPanel.css';

export interface LessonLookups {
  groups: Group[];
  slots: TimeSlot[];
  disciplines: Discipline[];
  classrooms: Classroom[];
  teachers: Teacher[];
  teacherDisciplines: TeacherDiscipline[];
  lessonTypes: LessonType[];
}

/** Строка нагрузки для быстрого заполнения новой пары. */
export interface QuickFillOption {
  id: string;
  label: string;
  discipline_id: number;
  teacher_id: number;
  lesson_type_id: number;
}

export type LessonPanelTarget =
  | { kind: 'lesson'; lesson: ApiLesson }
  | { kind: 'new'; groupId: number; timeslotId: number; date: string };

interface Draft {
  discipline_id: string;
  lesson_type_id: string;
  classroom_id: string;
  timeslot_id: string;
  group_id: string;
  date: string;
  subgroup: string;
  display_name: string;
  teacher_id: string; // только при создании
}

const opt = (v: string) => (v === '' ? null : Number(v));

function initialDraft(target: LessonPanelTarget, defaultTypeId: number | undefined): Draft {
  if (target.kind === 'lesson') {
    const l = target.lesson;
    return {
      discipline_id: l.discipline_id ? String(l.discipline_id) : '',
      lesson_type_id: String(l.lesson_type_id),
      classroom_id: l.classroom_id ? String(l.classroom_id) : '',
      timeslot_id: String(l.timeslot_id),
      group_id: String(l.group_id),
      date: l.date,
      subgroup: l.subgroup ? String(l.subgroup) : '',
      display_name: l.display_name ?? '',
      teacher_id: '',
    };
  }
  return {
    discipline_id: '',
    lesson_type_id: defaultTypeId == null ? '' : String(defaultTypeId),
    classroom_id: '',
    timeslot_id: String(target.timeslotId),
    group_id: String(target.groupId),
    date: target.date,
    subgroup: '',
    display_name: '',
    teacher_id: '',
  };
}

function TeachersBlock({ lesson, teachers, links }: { lesson: ApiLesson; teachers: Teacher[]; links: TeacherDiscipline[] }) {
  const invalidateSchedule = useInvalidateSchedule();
  const { data: rows, error: loadError } = useQuery({
    queryKey: queryKeys.lessonTeachers(lesson.id),
    queryFn: () => scheduleApi.lessonTeachers(lesson.id),
  });
  const [adding, setAdding] = useState('');
  const [error, setError] = useState<string | null>(null);

  const add = async () => {
    if (!adding) return;
    setError(null);
    try {
      await resource.create<TeacherLesson>('/schedule/lesson-teachers', { teacher_id: Number(adding), lesson_id: lesson.id });
      setAdding('');
      await invalidateSchedule();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const removeLink = async (id: number) => {
    setError(null);
    try {
      await resource.remove('/schedule/lesson-teachers', id);
      await invalidateSchedule();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const assigned = new Set(rows?.map((r) => r.teacher_id));
  const choice = teachersForDiscipline(teachers, links, lesson.discipline_id);
  const shownError = error ?? (loadError ? errorMessage(loadError) : null);

  return (
    <section className="lesson-teachers">
      <h3>Преподаватели</h3>
      {shownError && <Notice tone="error">{shownError}</Notice>}
      {rows === undefined ? (
        <p className="muted">Загружаем</p>
      ) : rows.length === 0 ? (
        <p className="muted">Никто не назначен. Пара не засчитается в нагрузку, пока нет преподавателя.</p>
      ) : (
        <ul className="lesson-teachers-list">
          {rows.map((t) => (
            <li key={t.id}>
              <span>
                <b>{teacherShortName(t)}</b>
                {t.teacher_role_name && <span className="muted"> {t.teacher_role_abbreviation ?? t.teacher_role_name}</span>}
              </span>
              <Button size="sm" variant="ghost" className="btn-ghost-danger" onClick={() => removeLink(t.id)}>
                Снять
              </Button>
            </li>
          ))}
        </ul>
      )}
      {rows && rows.length > 1 && (
        <p className="field-hint">Пары с несколькими преподавателями не засчитываются в нагрузку автоматически.</p>
      )}
      <div className="lesson-teachers-add">
        <select className="select" value={adding} onChange={(e) => setAdding(e.target.value)} aria-label="Назначить преподавателя">
          <option value="">Назначить преподавателя</option>
          {choice.teachers
            .filter((t) => !assigned.has(t.id))
            .map((t) => (
              <option key={t.id} value={t.id}>
                {teacherShortName(t)}
              </option>
            ))}
        </select>
        <Button onClick={add} disabled={!adding}>
          Назначить
        </Button>
      </div>
      {choice.fallback && <p className="field-hint">{FALLBACK_HINT}</p>}
    </section>
  );
}

interface LessonPanelProps {
  target: LessonPanelTarget;
  lookups: LessonLookups;
  quickFill?: QuickFillOption[];
  onClose: () => void;
}

export function LessonPanel({ target, lookups, quickFill, onClose }: LessonPanelProps) {
  const invalidateSchedule = useInvalidateSchedule();
  const [draft, setDraft] = useState<Draft>(() => initialDraft(target, lookups.lessonTypes[0]?.id));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }));

  const choiceFor = (disciplineId: string, keepId?: number | null) =>
    teachersForDiscipline(lookups.teachers, lookups.teacherDisciplines, opt(disciplineId), keepId);
  const teacherChoice = choiceFor(draft.discipline_id, opt(draft.teacher_id));
  const setDiscipline = (value: string) =>
    setDraft((d) => ({
      ...d,
      discipline_id: value,
      teacher_id: choiceFor(value).teachers.some((t) => String(t.id) === d.teacher_id) ? d.teacher_id : '',
    }));

  const lesson = target.kind === 'lesson' ? target.lesson : null;
  const group = lookups.groups.find((g) => String(g.id) === draft.group_id);
  const slot = lookups.slots.find((s) => String(s.id) === draft.timeslot_id);
  const discipline = lookups.disciplines.find((d) => String(d.id) === draft.discipline_id);
  const room = lookups.classrooms.find((c) => String(c.id) === draft.classroom_id);
  const people = group ? `${group.size} ${plural(group.size, 'человек', 'человека', 'человек')}` : '';
  const roomHint = !group
    ? undefined
    : room && roomTooSmall(room, group.size, opt(draft.subgroup))
      ? `Мест меньше, чем студентов: ${room.seats} на ${people}`
      : `В группе ${people}`;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const payload = {
      discipline_id: opt(draft.discipline_id),
      lesson_type_id: Number(draft.lesson_type_id),
      classroom_id: opt(draft.classroom_id),
      timeslot_id: Number(draft.timeslot_id),
      group_id: Number(draft.group_id),
      date: draft.date,
      subgroup: opt(draft.subgroup),
      display_name: draft.display_name.trim() || null,
    };
    try {
      if (lesson) {
        await resource.update<ApiLesson>('/schedule/lessons', lesson.id, payload);
        void invalidateSchedule();
        onClose();
      } else {
        const created = await resource.create<ApiLesson>('/schedule/lessons', payload);
        void invalidateSchedule();
        if (draft.teacher_id) {
          try {
            await resource.create('/schedule/lesson-teachers', { teacher_id: Number(draft.teacher_id), lesson_id: created.id });
            void invalidateSchedule();
          } catch (err) {
            setError(`Пара поставлена, но преподаватель не назначен. ${errorMessage(err)}`);
            return;
          }
        }
        onClose();
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!lesson) return;
    setError(null);
    try {
      await deleteLesson(lesson.id);
      void invalidateSchedule();
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const title = lesson ? (discipline?.name ?? lesson.display_name ?? 'Занятие') : 'Новое занятие';
  const subtitle = [
    group?.code,
    slot && `${slot.lesson_number} пара, ${hhmm(slot.start_time)}–${hhmm(slot.end_time)}`,
    formatDayLong(draft.date),
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <SidePanel
      title={title}
      subtitle={subtitle}
      onClose={onClose}
      footer={
        <>
          <Button type="submit" form="lesson-panel-form" variant="primary" busy={busy}>
            {lesson ? 'Сохранить' : 'Поставить пару'}
          </Button>
          <span style={{ marginLeft: 'auto' }}>{lesson && <ConfirmDelete onConfirm={remove} label="Удалить пару" text={`${title}: ${subtitle}. Назначения преподавателей удалятся вместе с парой.`} />}</span>
        </>
      }
    >
      <form id="lesson-panel-form" className="resource-form" onSubmit={submit}>
        {error && <Notice tone="error">{error}</Notice>}

        {!lesson && quickFill && quickFill.length > 0 && (
          <Field label="Из нагрузки группы" hint="Заполнит дисциплину, вид занятия и преподавателя">
            <select
              className="select"
              value=""
              onChange={(e) => {
                const q = quickFill.find((x) => String(x.id) === e.target.value);
                if (q) {
                  setDraft((d) => ({
                    ...d,
                    discipline_id: String(q.discipline_id),
                    teacher_id: String(q.teacher_id),
                    lesson_type_id: String(q.lesson_type_id),
                  }));
                }
              }}
            >
              <option value="">Выберите строку нагрузки</option>
              {quickFill.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.label}
                </option>
              ))}
            </select>
          </Field>
        )}

        <Field label="Дисциплина">
          <select className="select" value={draft.discipline_id} onChange={(e) => setDiscipline(e.target.value)}>
            <option value="">Без дисциплины</option>
            {lookups.disciplines.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Вид занятия">
          <select
            className="select"
            value={draft.lesson_type_id}
            onChange={(e) => set('lesson_type_id', e.target.value)}
            required
          >
            <option value="">Выберите</option>
            {lookups.lessonTypes.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </Field>

        <div className="teacher-form-row">
          <Field label="Дата">
            <input className="input" type="date" value={draft.date} onChange={(e) => set('date', e.target.value)} required />
          </Field>
          <Field label="Пара">
            <select className="select" value={draft.timeslot_id} onChange={(e) => set('timeslot_id', e.target.value)}>
              {lookups.slots.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.lesson_number} пара, {hhmm(s.start_time)}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <Field label="Аудитория" hint={roomHint}>
          <select className="select" value={draft.classroom_id} onChange={(e) => set('classroom_id', e.target.value)}>
            <option value="">Не указана</option>
            {lookups.classrooms
              .filter((c) => c.is_active || String(c.id) === draft.classroom_id)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}, {classroomCapacity(c)}
                </option>
              ))}
          </select>
        </Field>

        <Field label="Подгруппа" hint="Пусто — вся группа">
          <input
            className="input"
            type="number"
            min={1}
            value={draft.subgroup}
            onChange={(e) => set('subgroup', e.target.value)}
          />
        </Field>

        <Field label="Подпись в расписании (необязательно)" hint="Например, «Классный час» для пары без дисциплины">
          <input className="input" value={draft.display_name} onChange={(e) => set('display_name', e.target.value)} />
        </Field>

        {!lesson && (
          <Field label="Преподаватель (необязательно)" hint={teacherChoice.fallback ? FALLBACK_HINT : undefined}>
            <select className="select" value={draft.teacher_id} onChange={(e) => set('teacher_id', e.target.value)}>
              <option value="">Назначить позже</option>
              {teacherChoice.teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {teacherShortName(t)}
                </option>
              ))}
            </select>
          </Field>
        )}
      </form>

      {lesson && <TeachersBlock lesson={lesson} teachers={lookups.teachers} links={lookups.teacherDisciplines} />}
    </SidePanel>
  );
}
