import { useMemo, useState, type FormEvent } from 'react';
import { errorMessage } from '@/shared/api/http';
import type { WithId } from '@/shared/api/types';
import { useCollection } from '@/shared/api/useCollection';
import { useLookups } from '@/shared/api/useLookups';
import { refLabel } from '@/shared/config/labels';
import { formatDayShort, hhmm } from '@/shared/lib/date';
import { Button, ConfirmDelete, ConfirmDialog, EmptyState, Field, Notice, SidePanel, Skeleton } from '@/shared/ui';
import type { FieldDef, ResourceDef } from '../model/types';
import './ResourceEditor.css';

type Row = WithId & Record<string, unknown>;
type FormValues = Record<string, string | boolean>;

function toFormValues(fields: FieldDef[], row: Row | null): FormValues {
  const values: FormValues = {};
  for (const f of fields) {
    const raw = row ? row[f.key] : f.defaultValue;
    if (f.kind === 'bool') values[f.key] = Boolean(raw ?? false);
    else if (f.kind === 'time') values[f.key] = raw ? hhmm(String(raw)) : '';
    else values[f.key] = raw == null ? '' : String(raw);
  }
  return values;
}

function toPayload(fields: FieldDef[], values: FormValues): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  for (const f of fields) {
    const v = values[f.key];
    if (f.kind === 'bool') payload[f.key] = Boolean(v);
    else if (v === '' || v == null) payload[f.key] = f.optional ? null : f.kind === 'number' ? 0 : '';
    else if (f.kind === 'number' || f.kind === 'ref') payload[f.key] = Number(v);
    else if (f.kind === 'time') payload[f.key] = `${v}:00`;
    else payload[f.key] = String(v).trim();
  }
  return payload;
}

function CellValue({ field, value, lookups }: { field: FieldDef; value: unknown; lookups: Record<string, WithId[]> }) {
  if (field.kind === 'bool') {
    const [on, off] = field.boolLabels ?? ['Да', 'Нет'];
    return <span className={`tag ${value ? 'tag-ok' : 'tag-off'}`}>{value ? on : off}</span>;
  }
  if (value == null || value === '') return <span className="muted">—</span>;
  if (field.kind === 'ref' && field.ref) {
    return <>{refLabel(field.ref, lookups[field.ref]?.find((r) => r.id === value))}</>;
  }
  if (field.kind === 'time') return <>{hhmm(String(value))}</>;
  if (field.kind === 'date') return <>{formatDayShort(String(value))}</>;
  return <>{String(value)}</>;
}

interface EditorPanelProps {
  def: ResourceDef;
  row: Row | null;
  lookups: Record<string, WithId[]>;
  onClose: () => void;
  onSave: (payload: Record<string, unknown>) => Promise<void>;
  onDelete?: () => Promise<void>;
}

function EditorPanel({ def, row, lookups, onClose, onSave, onDelete }: EditorPanelProps) {
  const [values, setValues] = useState<FormValues>(() => toFormValues(def.fields, row));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const set = (key: string, value: string | boolean) => setValues((v) => ({ ...v, [key]: value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onSave(toPayload(def.fields, values));
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setError(null);
    try {
      await onDelete?.();
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const formId = `form-${def.slug}`;

  return (
    <SidePanel
      title={row ? def.rowTitle(row) : def.newTitle}
      subtitle={def.title}
      onClose={onClose}
      footer={
        <>
          <Button type="submit" form={formId} variant="primary" busy={busy}>
            {row ? 'Сохранить' : def.addLabel}
          </Button>
          <span style={{ marginLeft: 'auto' }}>{row && onDelete && <ConfirmDelete onConfirm={remove} title={`Удалить «${def.rowTitle(row)}»?`} />}</span>
        </>
      }
    >
      <form id={formId} className="resource-form" onSubmit={submit}>
        {row && def.editNote && <Notice>{def.editNote}</Notice>}
        {error && <Notice tone="error">{error}</Notice>}
        {def.fields.map((f) => {
          if (f.kind === 'bool') {
            return (
              <label key={f.key} className="check">
                <input type="checkbox" checked={Boolean(values[f.key])} onChange={(e) => set(f.key, e.target.checked)} />
                {f.label}
              </label>
            );
          }
          return (
            <Field key={f.key} label={f.optional ? `${f.label} (необязательно)` : f.label} hint={f.hint}>
              {(id) =>
                f.kind === 'ref' && f.ref ? (
                  <select
                    id={id}
                    className="select"
                    value={String(values[f.key])}
                    onChange={(e) => set(f.key, e.target.value)}
                    required={!f.optional}
                  >
                    <option value="">{f.optional ? 'Не выбрано' : 'Выберите'}</option>
                    {(lookups[f.ref] ?? []).map((r) => (
                      <option key={r.id} value={r.id}>
                        {refLabel(f.ref!, r)}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    id={id}
                    className="input"
                    type={f.kind === 'number' ? 'number' : f.kind}
                    min={f.kind === 'number' ? 0 : undefined}
                    value={String(values[f.key])}
                    placeholder={f.placeholder}
                    onChange={(e) => set(f.key, e.target.value)}
                    required={!f.optional}
                  />
                )
              }
            </Field>
          );
        })}
      </form>
    </SidePanel>
  );
}

export function ResourceEditor({ def }: { def: ResourceDef }) {
  const { rows, isLoading, error, create, update, remove, reload } = useCollection<Row>(def.path);
  const refPaths = useMemo(
    () => [...new Set(def.fields.filter((f) => f.kind === 'ref' && f.ref).map((f) => f.ref!))],
    [def.fields],
  );
  const { lookups } = useLookups(refPaths);
  const [editing, setEditing] = useState<Row | 'new' | null>(null);
  const [query, setQuery] = useState('');
  const [bulkError, setBulkError] = useState<string | null>(null);
  const [confirmingBulk, setConfirmingBulk] = useState(false);

  const runBulk = async () => {
    if (!def.bulkAction) return;
    setBulkError(null);
    try {
      await def.bulkAction.run();
    } catch (e) {
      setBulkError(errorMessage(e));
    }
    setConfirmingBulk(false);
    reload();
  };

  const tableFields = def.fields.filter((f) => f.inTable !== false);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? rows.filter((r) =>
          def.fields.some((f) => {
            const v = r[f.key];
            const text = f.kind === 'ref' && f.ref ? refLabel(f.ref, lookups[f.ref]?.find((x) => x.id === v)) : String(v ?? '');
            return text.toLowerCase().includes(q);
          }),
        )
      : rows;
    return def.sort ? [...filtered].sort(def.sort) : filtered;
  }, [rows, query, def, lookups]);

  const current = editing === 'new' ? null : editing;

  return (
    <div className="page-body">
      <section className="page-content">
        <header className="resource-head">
          <div>
            <h2>{def.title}</h2>
            <p className="muted">{def.description}</p>
          </div>
          <div className="page-header-actions">
            {def.bulkAction && rows.length > 0 && (
              <Button variant="secondary" onClick={() => setConfirmingBulk(true)}>
                {def.bulkAction.label}
              </Button>
            )}
            <Button variant="primary" onClick={() => setEditing('new')}>
              {def.addLabel}
            </Button>
          </div>
        </header>
        {bulkError && (
          <div className="resource-pad">
            <Notice tone="error">{bulkError}</Notice>
          </div>
        )}
        {confirmingBulk && def.bulkAction && (
          <ConfirmDialog
            title={def.bulkAction.confirmTitle}
            confirmLabel={def.bulkAction.label}
            onConfirm={runBulk}
            onClose={() => setConfirmingBulk(false)}
          >
            {def.bulkAction.confirmText}
          </ConfirmDialog>
        )}

        <div className="sheet">
          {rows.length > 6 && (
            <div className="resource-toolbar">
              <input
                className="input"
                type="search"
                placeholder="Поиск"
                aria-label={`Поиск: ${def.title}`}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <span className="muted">
                {visible.length} из {rows.length}
              </span>
            </div>
          )}

          {error ? (
            <div className="resource-pad">
              <Notice tone="error" action={<Button size="sm" onClick={reload}>Повторить</Button>}>
                Не удалось загрузить список. {error}
              </Notice>
            </div>
          ) : isLoading && rows.length === 0 ? (
            <Skeleton rows={5} />
          ) : rows.length === 0 ? (
            <EmptyState
              title="Пока пусто"
              action={
                <Button variant="primary" onClick={() => setEditing('new')}>
                  {def.addLabel}
                </Button>
              }
            >
              Добавьте первую запись — она сразу появится в выпадающих списках расписания.
            </EmptyState>
          ) : visible.length === 0 ? (
            <EmptyState title="Ничего не нашлось">Измените запрос поиска.</EmptyState>
          ) : (
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    {tableFields.map((f) => (
                      <th key={f.key} className={f.align === 'right' ? 'num' : undefined}>
                        {f.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visible.map((row) => (
                    <tr
                      key={row.id}
                      className={`is-clickable ${current?.id === row.id ? 'is-current' : ''}`}
                      onClick={() => setEditing(row)}
                    >
                      {tableFields.map((f, i) => (
                        <td key={f.key} className={f.align === 'right' ? 'num' : undefined}>
                          {i === 0 ? (
                            <button
                              type="button"
                              className="row-link"
                              onClick={(e) => {
                                e.stopPropagation();
                                setEditing(row);
                              }}
                            >
                              <CellValue field={f} value={row[f.key]} lookups={lookups} />
                            </button>
                          ) : (
                            <CellValue field={f} value={row[f.key]} lookups={lookups} />
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {editing && (
        <EditorPanel
          key={current ? current.id : 'new'}
          def={def}
          row={current}
          lookups={lookups}
          onClose={() => setEditing(null)}
          onSave={async (payload) => {
            if (current) await update(current.id, payload as Partial<Row>);
            else await create(payload as Omit<Row, 'id'>);
          }}
          onDelete={current ? () => remove(current.id) : undefined}
        />
      )}
    </div>
  );
}
