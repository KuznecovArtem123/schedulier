import { useState, type FormEvent } from 'react';
import { errorMessage } from '@/shared/api/http';
import type {
  AcademicPeriod,
  ControlForm,
  Discipline,
  Group,
  LessonType,
  Teacher,
  TeacherDiscipline,
  Workload,
  WorkloadBalance,
} from '@/shared/api/types';
import { teacherShortName } from '@/shared/config/labels';
import { FALLBACK_HINT, teachersForDiscipline } from '@/shared/lib/teachers';
import { Button, ConfirmDelete, Field, Meter, Notice, SidePanel, Skeleton } from '@/shared/ui';

export interface WorkloadLookups {
  disciplines: Discipline[];
  groups: Group[];
  teachers: Teacher[];
  teacherDisciplines: TeacherDiscipline[];
  periods: AcademicPeriod[];
  controlForms: ControlForm[];
  /** Виды занятий, по которым планируются часы. */
  planTypes: LessonType[];
}

/** Плановые часы по id вида занятий. */
export type Plan = Record<number, number>;

type Draft = Record<string, string>;

const KEYS = ['discipline_id', 'group_id', 'teacher_id', 'academic_period_id', 'control_form_id'] as const;

function toDraft(w: Workload | null, defaults: Partial<Workload>): Draft {
  const src = w ?? defaults;
  return Object.fromEntries(KEYS.map((k) => [k, src[k] == null ? '' : String(src[k])]));
}

function BalanceBreakdown({ balance, types }: { balance: WorkloadBalance; types: LessonType[] }) {
  const rows = types.filter((t) => (balance.planned_hours[t.code] ?? 0) > 0 || (balance.completed_hours[t.code] ?? 0) > 0);
  return (
    <div className="balance">
      <div className="balance-total">
        <span className="balance-big">{balance.completed_total}</span>
        <span className="muted">из {balance.planned_total} ч выполнено</span>
      </div>
      <p className="balance-remaining">
        {balance.remaining_total > 0
          ? `Осталось провести ${balance.remaining_total} ч, это ${Math.ceil(balance.remaining_total / 2)} пар.`
          : balance.remaining_total === 0
            ? 'План выполнен полностью.'
            : `Проведено сверх плана: ${-balance.remaining_total} ч.`}
      </p>

      <table className="balance-table">
        <caption className="visually-hidden">Выполнение по видам занятий</caption>
        <thead>
          <tr>
            <th>Вид занятий</th>
            <th className="num">Часы</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((t) => {
            const planned = balance.planned_hours[t.code] ?? 0;
            const done = balance.completed_hours[t.code] ?? 0;
            return (
              <tr key={t.id}>
                <td>
                  <span className="balance-type">{t.name}</span>
                  <Meter value={done} max={planned} label={t.name} size="sm" />
                </td>
                <td className="num">
                  {done} / {planned}
                  {done > planned && <span className="over-label">сверх плана</span>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="field-hint">
        Засчитываются пары с одним преподавателем, каждая — 2 часа. Защиты и кураторские часы в план не входят.
      </p>
    </div>
  );
}

interface WorkloadPanelProps {
  workload: Workload | null;
  balance: WorkloadBalance | undefined;
  plan: Plan;
  lookups: WorkloadLookups;
  defaults: Partial<Workload>;
  onClose: () => void;
  onSave: (payload: Omit<Workload, 'id'>, plan: Plan) => Promise<void>;
  onDelete?: () => Promise<void>;
}

export function WorkloadPanel({ workload, balance, plan, lookups, defaults, onClose, onSave, onDelete }: WorkloadPanelProps) {
  const [mode, setMode] = useState<'view' | 'edit'>(workload ? 'view' : 'edit');
  const [draft, setDraft] = useState<Draft>(() => toDraft(workload, defaults));
  // Только изменённые поля; остальные берутся из сохранённого плана.
  const [planDraft, setPlanDraft] = useState<Record<number, string>>({});
  const planValue = (typeId: number) => planDraft[typeId] ?? String(plan[typeId] ?? 0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const set = (key: string, value: string) => setDraft((d) => ({ ...d, [key]: value }));

  const choiceFor = (disciplineId: string) =>
    teachersForDiscipline(lookups.teachers, lookups.teacherDisciplines, disciplineId ? Number(disciplineId) : null, workload?.teacher_id);
  const teacherChoice = choiceFor(draft.discipline_id);

  const setDiscipline = (value: string) =>
    setDraft((d) => ({
      ...d,
      discipline_id: value,
      teacher_id: choiceFor(value).teachers.some((t) => String(t.id) === d.teacher_id) ? d.teacher_id : '',
    }));
  const name = (list: { id: number }[], id: number | undefined, fn: (r: never) => string) => {
    const row = list.find((r) => r.id === id);
    return row ? fn(row as never) : '—';
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const payload = Object.fromEntries(Object.entries(draft).map(([k, v]) => [k, Number(v || 0)])) as Omit<Workload, 'id'>;
      const hours = Object.fromEntries(lookups.planTypes.map((t) => [t.id, Number(planValue(t.id) || 0)]));
      await onSave(payload, hours);
      if (workload) setMode('view');
      else onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const title = workload
    ? name(lookups.disciplines, workload.discipline_id, (d: Discipline) => d.name)
    : 'Новая строка нагрузки';
  const subtitle = workload
    ? `${name(lookups.groups, workload.group_id, (g: Group) => g.code)}, ${name(lookups.teachers, workload.teacher_id, (t: Teacher) => teacherShortName(t))}`
    : 'Нагрузка';

  const select = (key: string, label: string, options: { id: number; label: string }[], hint?: string) => (
    <Field label={label} hint={hint}>
      <select
        className="select"
        value={draft[key]}
        onChange={(e) => (key === 'discipline_id' ? setDiscipline(e.target.value) : set(key, e.target.value))}
        required
      >
        <option value="">Выберите</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
    </Field>
  );

  return (
    <SidePanel
      title={title}
      subtitle={subtitle}
      onClose={onClose}
      footer={
        mode === 'view' ? (
          <>
            <Button key="edit" variant="secondary" onClick={() => setMode('edit')}>
              Изменить план
            </Button>
            <span style={{ marginLeft: 'auto' }}>
              {onDelete && (
                <ConfirmDelete
                  title={`Удалить нагрузку «${title}»?`}
                  text="План часов удалится вместе со строкой. Пары в расписании останутся."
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
        ) : (
          <>
            <Button key="save" type="submit" form="workload-form" variant="primary" busy={busy}>
              {workload ? 'Сохранить план' : 'Добавить нагрузку'}
            </Button>
            {workload && (
              <Button variant="ghost" onClick={() => setMode('view')}>
                Отмена
              </Button>
            )}
          </>
        )
      }
    >
      {error && (
        <div style={{ marginBottom: 14 }}>
          <Notice tone="error">{error}</Notice>
        </div>
      )}

      {mode === 'view' ? (
        balance ? <BalanceBreakdown balance={balance} types={lookups.planTypes} /> : <Skeleton rows={4} />
      ) : (
        <form id="workload-form" className="resource-form" onSubmit={submit}>
          {select('discipline_id', 'Дисциплина', lookups.disciplines.map((d) => ({ id: d.id, label: d.name })))}
          <div className="teacher-form-row">
            {select('group_id', 'Группа', lookups.groups.map((g) => ({ id: g.id, label: g.code })))}
            {select('control_form_id', 'Контроль', lookups.controlForms.map((c) => ({ id: c.id, label: c.name })))}
          </div>
          {select(
            'teacher_id',
            'Преподаватель',
            teacherChoice.teachers.map((t) => ({ id: t.id, label: teacherShortName(t) })),
            teacherChoice.fallback ? FALLBACK_HINT : undefined,
          )}
          {select('academic_period_id', 'Учебный период', lookups.periods.map((p) => ({ id: p.id, label: p.name })))}

          <fieldset className="plan-hours">
            <legend className="field-label">План, часов</legend>
            <div className="plan-hours-grid">
              {lookups.planTypes.map((t) => (
                <Field key={t.id} label={t.name}>
                  <input
                    className="input"
                    type="number"
                    min={0}
                    step={2}
                    value={planValue(t.id)}
                    onChange={(e) => setPlanDraft((p) => ({ ...p, [t.id]: e.target.value }))}
                  />
                </Field>
              ))}
            </div>
          </fieldset>
        </form>
      )}
    </SidePanel>
  );
}
