import { useMemo, useState, type FormEvent } from 'react';
import { errorMessage } from '@/shared/api/http';
import type { Discipline, Teacher, TeacherDiscipline, TeacherRole } from '@/shared/api/types';
import { byId, useCollection } from '@/shared/api/useCollection';
import { teacherFullName } from '@/shared/config/labels';
import { Button, ConfirmDelete, EmptyState, Field, Notice, Segmented, SidePanel, Skeleton } from '@/shared/ui';
import './TeachersPage.css';

type Filter = 'active' | 'all';

interface TeacherForm {
  last_name: string;
  first_name: string;
  patronymic: string;
  display_name: string;
  default_teacher_role_id: string;
  is_active: boolean;
  disciplineIds: number[];
}

function TeacherPanel({
  teacher,
  roles,
  disciplines,
  linkedIds,
  onClose,
  onSave,
  onDelete,
}: {
  teacher: Teacher | null;
  roles: TeacherRole[];
  disciplines: Discipline[];
  linkedIds: number[];
  onClose: () => void;
  onSave: (form: TeacherForm) => Promise<void>;
  onDelete?: () => Promise<void>;
}) {
  const [form, setForm] = useState<TeacherForm>({
    last_name: teacher?.last_name ?? '',
    first_name: teacher?.first_name ?? '',
    patronymic: teacher?.patronymic ?? '',
    display_name: teacher?.display_name ?? '',
    default_teacher_role_id: teacher?.default_teacher_role_id ? String(teacher.default_teacher_role_id) : '',
    is_active: teacher?.is_active ?? true,
    disciplineIds: linkedIds,
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const set = <K extends keyof TeacherForm>(key: K, value: TeacherForm[K]) => setForm((f) => ({ ...f, [key]: value }));
  const toggleDiscipline = (id: number) =>
    set('disciplineIds', form.disciplineIds.includes(id) ? form.disciplineIds.filter((d) => d !== id) : [...form.disciplineIds, id]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onSave(form);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SidePanel
      title={teacher ? teacherFullName(teacher) : 'Новый преподаватель'}
      subtitle="Преподаватели"
      onClose={onClose}
      footer={
        <>
          <Button type="submit" form="teacher-form" variant="primary" busy={busy}>
            {teacher ? 'Сохранить' : 'Добавить преподавателя'}
          </Button>
          <span style={{ marginLeft: 'auto' }}>
            {onDelete && (
              <ConfirmDelete
                title={`Удалить преподавателя ${teacher ? teacherFullName(teacher) : ''}?`}
                text="Если у преподавателя есть пары или нагрузка, сервер не даст его удалить — сначала снимите его с них."
                onConfirm={async () => {
                  try {
                    await onDelete();
                    onClose();
                  } catch (err) {
                    setError(errorMessage(err));
                  }
                }}
              />
            )}
          </span>
        </>
      }
    >
      <form id="teacher-form" className="resource-form" onSubmit={submit}>
        {error && <Notice tone="error">{error}</Notice>}
        <Field label="Фамилия">
          {(id) => <input id={id} className="input" value={form.last_name} onChange={(e) => set('last_name', e.target.value)} required />}
        </Field>
        <div className="teacher-form-row">
          <Field label="Имя">
            {(id) => <input id={id} className="input" value={form.first_name} onChange={(e) => set('first_name', e.target.value)} required />}
          </Field>
          <Field label="Отчество">
            {(id) => <input id={id} className="input" value={form.patronymic} onChange={(e) => set('patronymic', e.target.value)} />}
          </Field>
        </div>
        <Field label="Звание по умолчанию" hint="На конкретной паре звание можно переопределить">
          {(id) => (
            <select id={id} className="select" value={form.default_teacher_role_id} onChange={(e) => set('default_teacher_role_id', e.target.value)}>
              <option value="">Без звания</option>
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Как писать в расписании" hint="Если пусто — фамилия и инициалы">
          {(id) => (
            <input
              id={id}
              className="input"
              value={form.display_name}
              onChange={(e) => set('display_name', e.target.value)}
              placeholder="Иванова М. П."
            />
          )}
        </Field>
        <label className="check">
          <input type="checkbox" checked={form.is_active} onChange={(e) => set('is_active', e.target.checked)} />
          Работает в этом семестре
        </label>

        <fieldset className="discipline-picker">
          <legend className="field-label">Ведёт дисциплины</legend>
          {disciplines.length === 0 ? (
            <p className="muted">Сначала добавьте дисциплины в справочниках.</p>
          ) : (
            <div className="discipline-picker-list">
              {disciplines.map((d) => (
                <label key={d.id} className="check">
                  <input type="checkbox" checked={form.disciplineIds.includes(d.id)} onChange={() => toggleDiscipline(d.id)} />
                  {d.name}
                </label>
              ))}
            </div>
          )}
        </fieldset>
      </form>
    </SidePanel>
  );
}

export function TeachersPage() {
  const teachers = useCollection<Teacher>('/teachers');
  const roles = useCollection<TeacherRole>('/teachers/roles');
  const disciplines = useCollection<Discipline>('/catalog/disciplines');
  const links = useCollection<TeacherDiscipline>('/teachers/disciplines');

  const [filter, setFilter] = useState<Filter>('active');
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<Teacher | 'new' | null>(null);

  const roleById = useMemo(() => byId(roles.rows), [roles.rows]);
  const disciplineById = useMemo(() => byId(disciplines.rows), [disciplines.rows]);
  const sortedDisciplines = useMemo(
    () => [...disciplines.rows].sort((a, b) => a.name.localeCompare(b.name, 'ru')),
    [disciplines.rows],
  );

  const disciplinesOf = (teacherId: number) =>
    links.rows.filter((l) => l.teacher_id === teacherId).map((l) => l.discipline_id);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return teachers.rows
      .filter((t) => filter === 'all' || t.is_active)
      .filter((t) => !q || teacherFullName(t).toLowerCase().includes(q))
      .sort((a, b) => a.last_name.localeCompare(b.last_name, 'ru'));
  }, [teachers.rows, filter, query]);

  const current = editing === 'new' ? null : editing;
  const activeCount = teachers.rows.filter((t) => t.is_active).length;

  const save = async (form: TeacherForm) => {
    const payload = {
      last_name: form.last_name.trim(),
      first_name: form.first_name.trim(),
      patronymic: form.patronymic.trim() || null,
      display_name: form.display_name.trim() || null,
      default_teacher_role_id: form.default_teacher_role_id ? Number(form.default_teacher_role_id) : null,
      is_active: form.is_active,
    };
    const saved = current ? await teachers.update(current.id, payload) : await teachers.create(payload);

    // Синхронизируем связи «преподаватель — дисциплина».
    const existing = links.rows.filter((l) => l.teacher_id === saved.id);
    const toRemove = existing.filter((l) => !form.disciplineIds.includes(l.discipline_id));
    const toAdd = form.disciplineIds.filter((id) => !existing.some((l) => l.discipline_id === id));
    await Promise.all([
      ...toRemove.map((l) => links.remove(l.id)),
      ...toAdd.map((discipline_id) => links.create({ teacher_id: saved.id, discipline_id })),
    ]);
  };

  const remove = async (teacher: Teacher) => {
    // Связи с дисциплинами удаляем первыми, иначе сервер не даст удалить преподавателя.
    await Promise.all(links.rows.filter((l) => l.teacher_id === teacher.id).map((l) => links.remove(l.id)));
    await teachers.remove(teacher.id);
  };

  const isLoading = teachers.isLoading && teachers.rows.length === 0;

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>Преподаватели</h1>
          <p>
            {teachers.rows.length > 0
              ? `${activeCount} работают в этом семестре, всего в базе ${teachers.rows.length}.`
              : 'Преподаватели, их звания и дисциплины, которые они ведут.'}
          </p>
        </div>
        <div className="page-header-actions">
          <Button variant="primary" onClick={() => setEditing('new')}>
            Добавить преподавателя
          </Button>
        </div>
      </header>

      <div className="page-body">
        <section className="page-content">
          <div className="sheet">
            <div className="resource-toolbar">
              <input
                className="input"
                type="search"
                placeholder="Поиск по фамилии"
                aria-label="Поиск по фамилии"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <Segmented
                label="Показать"
                value={filter}
                onChange={setFilter}
                options={[
                  { value: 'active', label: 'Работают' },
                  { value: 'all', label: 'Все' },
                ]}
              />
            </div>

            {teachers.error ? (
              <div className="resource-pad">
                <Notice tone="error" action={<Button size="sm" onClick={teachers.reload}>Повторить</Button>}>
                  Не удалось загрузить преподавателей. {teachers.error}
                </Notice>
              </div>
            ) : isLoading ? (
              <Skeleton rows={6} />
            ) : visible.length === 0 ? (
              <EmptyState
                title={teachers.rows.length === 0 ? 'Преподавателей пока нет' : 'Никого не нашлось'}
                action={
                  teachers.rows.length === 0 && (
                    <Button variant="primary" onClick={() => setEditing('new')}>
                      Добавить преподавателя
                    </Button>
                  )
                }
              >
                {teachers.rows.length === 0
                  ? 'Добавьте преподавателей, чтобы назначать их на пары и распределять нагрузку.'
                  : 'Измените запрос или покажите всех, включая неработающих.'}
              </EmptyState>
            ) : (
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Преподаватель</th>
                      <th>Звание</th>
                      <th>Дисциплины</th>
                      <th>Статус</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((t) => {
                      const role = t.default_teacher_role_id ? roleById.get(t.default_teacher_role_id) : undefined;
                      const ds = disciplinesOf(t.id);
                      return (
                        <tr
                          key={t.id}
                          className={`is-clickable ${current?.id === t.id ? 'is-current' : ''}`}
                          onClick={() => setEditing(t)}
                        >
                          <td>
                            <button
                              type="button"
                              className="row-link"
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditing(t);
                              }}
                            >
                              {teacherFullName(t)}
                            </button>
                          </td>
                          <td>{role ? role.name : <span className="muted">—</span>}</td>
                          <td>
                            {ds.length === 0 ? (
                              <span className="muted">Не назначены</span>
                            ) : (
                              <span className="teacher-disciplines">
                                {ds.map((id) => (
                                  <span key={id} className="tag tag-violet">
                                    {disciplineById.get(id)?.name ?? `#${id}`}
                                  </span>
                                ))}
                              </span>
                            )}
                          </td>
                          <td>
                            <span className={`tag ${t.is_active ? 'tag-ok' : 'tag-off'}`}>
                              {t.is_active ? 'Работает' : 'Не работает'}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>

        {editing && (
          <TeacherPanel
            key={current ? current.id : 'new'}
            teacher={current}
            roles={[...roles.rows].sort((a, b) => a.display_order - b.display_order)}
            disciplines={sortedDisciplines}
            linkedIds={current ? disciplinesOf(current.id) : []}
            onClose={() => setEditing(null)}
            onSave={save}
            onDelete={current ? () => remove(current) : undefined}
          />
        )}
      </div>
    </div>
  );
}
