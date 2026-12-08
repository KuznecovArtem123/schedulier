import { useEffect, useState, type FormEvent } from 'react';
import { errorMessage } from '@/shared/api/http';
import { resource, scheduleApi } from '@/shared/api/resource';
import type {
  ApiLesson,
  Classroom,
  Discipline,
  Group,
  LessonTeacherDisplay,
  LessonType,
  Teacher,
  TeacherLesson,
  TimeSlot,
} from '@/shared/api/types';
import { teacherShortName } from '@/shared/config/labels';
import { formatDayLong, hhmm } from '@/shared/lib/date';
import { Button, ConfirmDelete, Field, Notice, SidePanel } from '@/shared/ui';
import './LessonPanel.css';

export interface LessonLookups {
  groups: Group[];
  slots: TimeSlot[];
  disciplines: Discipline[];
  classrooms: Classroom[];
  teachers: Teacher[];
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

export function teacherDisplay(t: Pick<LessonTeacherDisplay, 'display_name' | 'last_name' | 'first_name' | 'patronymic'>) {
  return t.display_name || `${t.last_name} ${t.first_name[0]}.${t.patronymic ? ` ${t.patronymic[0]}.` : ''}`;
}

function TeachersBlock({ lesson, teachers, onChanged }: { lesson: ApiLesson; teachers: Teacher[]; onChanged: () => void }) {
  const [list, setList] = useState<{ lessonId: number; rows: LessonTeacherDisplay[] } | null>(null);
  const [adding, setAdding] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    scheduleApi
      .lessonTeachers(lesson.id)
      .then((rows) => !cancelled && setList({ lessonId: lesson.id, rows }))
      .catch((e) => !cancelled && setError(errorMessage(e)));
    return () => {
      cancelled = true;
    };
  }, [lesson.id, version]);

  const rows = list?.lessonId === lesson.id ? list.rows : null;
  const refresh = () => {
    setVersion((v) => v + 1);
    onChanged();
  };

  const add = async () => {
    if (!adding) return;
    setError(null);
    try {
      await resource.create<TeacherLesson>('/schedule/lesson-teachers', { teacher_id: Number(adding), lesson_id: lesson.id });
      setAdding('');
      refresh();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const removeLink = async (id: number) => {
    setError(null);
    try {
      await resource.remove('/schedule/lesson-teachers', id);
      refresh();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const assigned = new Set(rows?.map((r) => r.teacher_id));

  return (
    <section className="lesson-teachers">
      <h3>Преподаватели</h3>
      {error && <Notice tone="error">{error}</Notice>}
      {rows === null ? (
        <p className="muted">Загружаем</p>
      ) : rows.length === 0 ? (
        <p className="muted">Никто не назначен. Пара не засчитается в нагрузку, пока нет преподавателя.</p>
      ) : (
        <ul className="lesson-teachers-list">
          {rows.map((t) => (
            <li key={t.id}>
              <span>
                <b>{teacherDisplay(t)}</b>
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
          {teachers
            .filter((t) => t.is_active && !assigned.has(t.id))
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
    </section>
  );
}

interface LessonPanelProps {
  target: LessonPanelTarget;
  lookups: LessonLookups;
  quickFill?: QuickFillOption[];
  onClose: () => void;
  onChanged: () => void;
}

export function LessonPanel({ target, lookups, quickFill, onClose, onChanged }: LessonPanelProps) {
  const [draft, setDraft] = useState<Draft>(() => initialDraft(target, lookups.lessonTypes[0]?.id));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }));

  const lesson = target.kind === 'lesson' ? target.lesson : null;
  const group = lookups.groups.find((g) => String(g.id) === draft.group_id);
  const slot = lookups.slots.find((s) => String(s.id) === draft.timeslot_id);
  const discipline = lookups.disciplines.find((d) => String(d.id) === draft.discipline_id);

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
        onChanged();
        onClose();
      } else {
        const created = await resource.create<ApiLesson>('/schedule/lessons', payload);
        onChanged();
        if (draft.teacher_id) {
          try {
            await resource.create('/schedule/lesson-teachers', { teacher_id: Number(draft.teacher_id), lesson_id: created.id });
            onChanged();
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
      onChanged();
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
          <span style={{ marginLeft: 'auto' }}>{lesson && <ConfirmDelete onConfirm={remove} label="Удалить пару" />}</span>
        </>
      }
    >
      <form id="lesson-panel-form" className="resource-form" onSubmit={submit}>
        {error && <Notice tone="error">{error}</Notice>}

        {!lesson && quickFill && quickFill.length > 0 && (
          <Field label="Из нагрузки группы" hint="Заполнит дисциплину, вид занятия и преподавателя">
            {(id) => (
              <select
                id={id}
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
            )}
          </Field>
        )}

        <Field label="Дисциплина">
          {(id) => (
            <select id={id} className="select" value={draft.discipline_id} onChange={(e) => set('discipline_id', e.target.value)}>
              <option value="">Без дисциплины</option>
              {lookups.disciplines.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          )}
        </Field>

        <Field label="Вид занятия">
          {(id) => (
            <select
              id={id}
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
          )}
        </Field>

        <div className="teacher-form-row">
          <Field label="Пара">
            {(id) => (
              <select id={id} className="select" value={draft.timeslot_id} onChange={(e) => set('timeslot_id', e.target.value)}>
                {lookups.slots.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.lesson_number} пара, {hhmm(s.start_time)}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Аудитория">
            {(id) => (
              <select id={id} className="select" value={draft.classroom_id} onChange={(e) => set('classroom_id', e.target.value)}>
                <option value="">Не указана</option>
                {lookups.classrooms
                  .filter((c) => c.is_active || String(c.id) === draft.classroom_id)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}, {c.seats} мест{c.computers ? `, ${c.computers} ПК` : ''}
                    </option>
                  ))}
              </select>
            )}
          </Field>
        </div>

        <div className="teacher-form-row">
          <Field label="Дата">
            {(id) => (
              <input id={id} className="input" type="date" value={draft.date} onChange={(e) => set('date', e.target.value)} required />
            )}
          </Field>
          <Field label="Подгруппа" hint="Пусто — вся группа">
            {(id) => (
              <input
                id={id}
                className="input"
                type="number"
                min={1}
                value={draft.subgroup}
                onChange={(e) => set('subgroup', e.target.value)}
              />
            )}
          </Field>
        </div>

        <Field label="Подпись в расписании (необязательно)" hint="Например, «Классный час» для пары без дисциплины">
          {(id) => (
            <input id={id} className="input" value={draft.display_name} onChange={(e) => set('display_name', e.target.value)} />
          )}
        </Field>

        {!lesson && (
          <Field label="Преподаватель (необязательно)">
            {(id) => (
              <select id={id} className="select" value={draft.teacher_id} onChange={(e) => set('teacher_id', e.target.value)}>
                <option value="">Назначить позже</option>
                {lookups.teachers
                  .filter((t) => t.is_active)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {teacherShortName(t)}
                    </option>
                  ))}
              </select>
            )}
          </Field>
        )}
      </form>

      {lesson && <TeachersBlock lesson={lesson} teachers={lookups.teachers} onChanged={onChanged} />}
    </SidePanel>
  );
}

/** Сначала снимает преподавателей: занятие с назначениями сервер удалить не даст. */
export async function deleteLesson(lessonId: number) {
  const links = await scheduleApi.lessonTeachers(lessonId);
  await Promise.all(links.map((l) => resource.remove('/schedule/lesson-teachers', l.id)));
  await resource.remove('/schedule/lessons', lessonId);
}
