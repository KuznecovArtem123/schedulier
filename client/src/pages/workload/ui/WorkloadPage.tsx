import { useMemo, useState } from 'react';
import { useInvalidateBalances } from '@/shared/api/queryClient';
import type { AcademicPeriod, ControlForm, Discipline, Group, LessonType, Teacher, Workload, WorkloadHours } from '@/shared/api/types';
import { useBalances } from '@/shared/api/useBalances';
import { byId, useCollection } from '@/shared/api/useCollection';
import { teacherShortName } from '@/shared/config/labels';
import { NON_COUNTED_CODES } from '@/shared/config/lessonTypes';
import { toIsoDate } from '@/shared/lib/date';
import { Button, EmptyState, Field, Meter, Notice, Skeleton } from '@/shared/ui';
import { WorkloadPanel, type Plan } from './WorkloadPanel';
import './WorkloadPage.css';

export function WorkloadPage() {
  const workload = useCollection<Workload>('/workload');
  const hours = useCollection<WorkloadHours>('/workload/hours');
  const lessonTypes = useCollection<LessonType>('/catalog/lesson-types');
  const disciplines = useCollection<Discipline>('/catalog/disciplines');
  const groups = useCollection<Group>('/catalog/student-groups');
  const teachers = useCollection<Teacher>('/teachers');
  const periods = useCollection<AcademicPeriod>('/catalog/academic-periods');
  const controlForms = useCollection<ControlForm>('/catalog/control-forms');

  const [periodChoice, setPeriodChoice] = useState<number | null>(null);
  const [groupId, setGroupId] = useState<number | 0>(0);
  const [teacherId, setTeacherId] = useState<number | 0>(0);
  const [editing, setEditing] = useState<Workload | 'new' | null>(null);
  const invalidateBalances = useInvalidateBalances();

  // По умолчанию — семестр, в который попадает сегодняшняя дата.
  const today = toIsoDate(new Date());
  const sortedPeriods = useMemo(() => [...periods.rows].sort((a, b) => a.start_date.localeCompare(b.start_date)), [periods.rows]);
  const currentPeriod = sortedPeriods.find((p) => p.start_date <= today && today <= p.end_date) ?? sortedPeriods[0];
  const periodId = periodChoice ?? currentPeriod?.id ?? 0;

  const maps = {
    discipline: useMemo(() => byId(disciplines.rows), [disciplines.rows]),
    group: useMemo(() => byId(groups.rows), [groups.rows]),
    teacher: useMemo(() => byId(teachers.rows), [teachers.rows]),
    control: useMemo(() => byId(controlForms.rows), [controlForms.rows]),
  };

  const visible = useMemo(
    () =>
      workload.rows
        .filter((w) => !periodId || w.academic_period_id === periodId)
        .filter((w) => !groupId || w.group_id === groupId)
        .filter((w) => !teacherId || w.teacher_id === teacherId)
        .sort(
          (a, b) =>
            (maps.group.get(a.group_id)?.code ?? '').localeCompare(maps.group.get(b.group_id)?.code ?? '', 'ru') ||
            (maps.discipline.get(a.discipline_id)?.name ?? '').localeCompare(maps.discipline.get(b.discipline_id)?.name ?? '', 'ru'),
        ),
    [workload.rows, periodId, groupId, teacherId, maps.group, maps.discipline],
  );

  const { balances, error: balanceError } = useBalances(visible);

  const planTypes = useMemo(() => lessonTypes.rows.filter((t) => !NON_COUNTED_CODES.has(t.code)), [lessonTypes.rows]);
  const planOf = (workloadId: number): Plan =>
    Object.fromEntries(hours.rows.filter((h) => h.workload_id === workloadId).map((h) => [h.lesson_type_id, h.hours]));

  /** Приводит строки /workload/hours к плану: создаёт, меняет или удаляет по виду занятий. */
  const savePlan = async (workloadId: number, plan: Plan) => {
    const existing = hours.rows.filter((h) => h.workload_id === workloadId);
    for (const [typeId, value] of Object.entries(plan)) {
      const row = existing.find((h) => h.lesson_type_id === Number(typeId));
      if (row && value === 0) await hours.remove(row.id);
      else if (row && row.hours !== value) await hours.update(row.id, { hours: value });
      else if (!row && value > 0) await hours.create({ workload_id: workloadId, lesson_type_id: Number(typeId), hours: value });
    }
  };

  const totals = visible.reduce(
    (acc, w) => {
      const b = balances[w.id];
      if (b) {
        acc.planned += b.planned_total;
        acc.done += b.completed_total;
      }
      return acc;
    },
    { planned: 0, done: 0 },
  );

  const current = editing === 'new' ? null : editing;
  const isLoading = workload.isLoading && workload.rows.length === 0;

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>Нагрузка</h1>
          <p>
            Плановые часы по дисциплинам и сколько из них уже проведено по расписанию.
            {totals.planned > 0 &&
              ` В выборке: ${totals.done} из ${totals.planned} ч (${Math.round((totals.done / totals.planned) * 100)}%).`}
          </p>
        </div>
        <div className="page-header-actions">
          <Button variant="primary" onClick={() => setEditing('new')}>
            Добавить нагрузку
          </Button>
        </div>
      </header>

      <div className="page-body">
        <section className="page-content">
          <div className="filters">
            <Field label="Семестр">
              {(id) => (
                <select id={id} className="select" value={periodId} onChange={(e) => setPeriodChoice(Number(e.target.value))}>
                  {sortedPeriods.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label="Группа">
              {(id) => (
                <select id={id} className="select" value={groupId} onChange={(e) => setGroupId(Number(e.target.value))}>
                  <option value={0}>Все группы</option>
                  {groups.rows.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.code}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label="Преподаватель">
              {(id) => (
                <select id={id} className="select" value={teacherId} onChange={(e) => setTeacherId(Number(e.target.value))}>
                  <option value={0}>Все преподаватели</option>
                  {teachers.rows.map((t) => (
                    <option key={t.id} value={t.id}>
                      {teacherShortName(t)}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          </div>

          {balanceError && (
            <div style={{ marginBottom: 12 }}>
              <Notice tone="error">Не удалось посчитать выполнение. {balanceError}</Notice>
            </div>
          )}

          <div className="sheet">
            {workload.error ? (
              <div className="resource-pad">
                <Notice tone="error" action={<Button size="sm" onClick={workload.reload}>Повторить</Button>}>
                  Не удалось загрузить нагрузку. {workload.error}
                </Notice>
              </div>
            ) : isLoading ? (
              <Skeleton rows={6} />
            ) : visible.length === 0 ? (
              <EmptyState
                title={workload.rows.length === 0 ? 'Нагрузка ещё не распределена' : 'В этой выборке строк нет'}
                action={
                  <Button variant="primary" onClick={() => setEditing('new')}>
                    Добавить нагрузку
                  </Button>
                }
              >
                {workload.rows.length === 0
                  ? 'Укажите дисциплину, группу и преподавателя, а также план часов по видам занятий.'
                  : 'Выберите другой семестр, группу или преподавателя.'}
              </EmptyState>
            ) : (
              <div className="table-scroll">
                <table className="data-table workload-table">
                  <thead>
                    <tr>
                      <th>Дисциплина</th>
                      <th>Группа</th>
                      <th>Преподаватель</th>
                      <th>Контроль</th>
                      <th className="workload-progress-col">Проведено</th>
                      <th className="num">Осталось</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((w) => {
                      const b = balances[w.id];
                      const teacher = maps.teacher.get(w.teacher_id);
                      return (
                        <tr
                          key={w.id}
                          className={`is-clickable ${current?.id === w.id ? 'is-current' : ''}`}
                          onClick={() => setEditing(w)}
                        >
                          <td>
                            <button
                              type="button"
                              className="row-link"
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditing(w);
                              }}
                            >
                              {maps.discipline.get(w.discipline_id)?.name ?? '—'}
                            </button>
                          </td>
                          <td>{maps.group.get(w.group_id)?.code ?? '—'}</td>
                          <td>{teacher ? teacherShortName(teacher) : '—'}</td>
                          <td className="muted">{maps.control.get(w.control_form_id)?.name ?? '—'}</td>
                          <td className="workload-progress-col">
                            {b ? (
                              <div className="workload-progress">
                                <Meter value={b.completed_total} max={b.planned_total} label="Проведено часов" />
                                <span className="workload-progress-text">
                                  {b.completed_total} из {b.planned_total} ч
                                </span>
                              </div>
                            ) : (
                              <span className="muted">Считаем</span>
                            )}
                          </td>
                          <td className="num">
                            {b ? (
                              b.remaining_total < 0 ? (
                                <span className="over-label">+{-b.remaining_total} ч сверх плана</span>
                              ) : (
                                `${b.remaining_total} ч`
                              )
                            ) : (
                              '—'
                            )}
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
          <WorkloadPanel
            key={current ? current.id : 'new'}
            workload={current}
            balance={current ? balances[current.id] : undefined}
            plan={current ? planOf(current.id) : {}}
            lookups={{
              disciplines: [...disciplines.rows].sort((a, b) => a.name.localeCompare(b.name, 'ru')),
              groups: groups.rows,
              teachers: teachers.rows,
              periods: sortedPeriods,
              controlForms: controlForms.rows,
              planTypes,
            }}
            defaults={{
              academic_period_id: periodId || undefined,
              group_id: groupId || undefined,
              teacher_id: teacherId || undefined,
            }}
            onClose={() => setEditing(null)}
            onSave={async (payload, plan) => {
              const saved = current ? await workload.update(current.id, payload) : await workload.create(payload);
              await savePlan(saved.id, plan);
              await invalidateBalances();
              if (current) setEditing(saved);
            }}
            onDelete={
              current
                ? async () => {
                    await workload.remove(current.id);
                    hours.reload(); // часы строки сервер удаляет каскадом
                  }
                : undefined
            }
          />
        )}
      </div>
    </div>
  );
}
