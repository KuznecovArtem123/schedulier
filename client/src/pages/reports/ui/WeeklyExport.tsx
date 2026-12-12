import { useMemo, useState } from 'react';
import { errorMessage } from '@/shared/api/http';
import { reportsApi } from '@/shared/api/resource';
import type { Department, Group, Specialization } from '@/shared/api/types';
import { useCollection } from '@/shared/api/useCollection';
import { addDays, defaultWeek, formatWeekRange, fromIsoDate, toIsoDate } from '@/shared/lib/date';
import { saveFile } from '@/shared/lib/download';
import { plural } from '@/shared/lib/plural';
import { Button, ConfirmDelete, Field, Notice, Skeleton } from '@/shared/ui';
import { MAX_SHEETS, sheetGroups, sheetProblems, sheetTitle, useExportDraft, type Signers } from '../model/exportDraft';

interface Course {
  key: string;
  label: string;
  codes: string[];
}

const SIGNERS: { key: keyof Signers; label: string; hint: string }[] = [
  { key: 'deputy', label: 'Зам. директора по УМР', hint: 'Гриф «Согласовано», слева в шапке' },
  { key: 'director', label: 'Директор', hint: 'Гриф «Утверждаю», справа в шапке' },
  { key: 'dispatcher', label: 'Диспетчер', hint: 'Строка под расписанием' },
];

const sheetsLabel = (n: number) => `${n} ${plural(n, 'лист', 'листа', 'листов')}`;
const groupsLabel = (n: number) => `${n} ${plural(n, 'группа', 'группы', 'групп')}`;

export function WeeklyExport() {
  const groups = useCollection<Group>('/catalog/student-groups');
  const specializations = useCollection<Specialization>('/catalog/specializations');
  const departments = useCollection<Department>('/catalog/departments');
  const draft = useExportDraft();

  const [weekStart, setWeekStart] = useState(defaultWeek);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'info' | 'error'; text: string } | null>(null);

  const courses = useMemo<Course[]>(() => {
    const departmentOf = new Map(specializations.rows.map((s) => [s.id, s.department_id]));
    const abbr = new Map(departments.rows.map((d) => [d.id, d.abbreviation]));
    const byKey = new Map<string, Course>();
    for (const g of [...groups.rows].sort((a, b) => a.code.localeCompare(b.code, 'ru'))) {
      const dep = departmentOf.get(g.specialization_id);
      const key = `${dep}-${g.course}`;
      const course = byKey.get(key) ?? { key, label: `${abbr.get(dep ?? 0) ?? 'Без отделения'}, ${g.course} курс`, codes: [] };
      course.codes.push(g.code);
      byKey.set(key, course);
    }
    return [...byKey.values()].sort((a, b) => a.label.localeCompare(b.label, 'ru', { numeric: true }));
  }, [groups.rows, specializations.rows, departments.rows]);

  const knownCodes = useMemo(() => new Set(groups.rows.map((g) => g.code)), [groups.rows]);
  const problems = sheetProblems(draft.sheets, knownCodes);
  const placed = new Set(draft.sheets.flatMap(sheetGroups));
  const filename = `schedule_${weekStart}.xlsx`;
  const tooMany = draft.sheets.length > MAX_SHEETS;
  const blocker =
    draft.sheets.length === 0
      ? 'Добавьте хотя бы один лист.'
      : tooMany
        ? `В книге может быть не больше ${MAX_SHEETS} листов.`
        : problems.size > 0
          ? 'Исправьте отмеченные листы.'
          : null;

  const shiftWeek = (days: number) => {
    setWeekStart(toIsoDate(addDays(fromIsoDate(weekStart), days)));
    setNotice(null);
  };

  const addCourse = (key: string) => {
    const course = courses.find((c) => c.key === key);
    if (!course) return;
    const fresh = course.codes.filter((code) => !placed.has(code));
    if (fresh.length === 0) setNotice({ tone: 'info', text: `Все группы (${course.label}) уже есть в листах.` });
    else {
      draft.addGroups(fresh);
      setNotice(null);
    }
  };

  const download = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const { blob, filename: saved } = await reportsApi.weeklyScheduleXlsx({
        week_start: weekStart,
        sheets: draft.sheets.map((s) => ({ groups: sheetGroups(s), sheet_name: s.name.trim() || undefined })),
        deputy_director_name: draft.signers.deputy.trim() || undefined,
        director_name: draft.signers.director.trim() || undefined,
        dispatcher_name: draft.signers.dispatcher.trim() || undefined,
      });
      saveFile(blob, saved);
      setNotice({ tone: 'info', text: `Файл ${saved} скачан.` });
    } catch (e) {
      setNotice({ tone: 'error', text: `Не удалось собрать файл. ${errorMessage(e)}` });
    } finally {
      setBusy(false);
    }
  };

  const groupOptions = courses.map((c) => (
    <optgroup key={c.key} label={c.label}>
      {c.codes.map((code) => (
        <option key={code} value={code}>
          {code}
        </option>
      ))}
    </optgroup>
  ));

  return (
    <section className="sheet report" aria-labelledby="weekly-export-title">
      <header className="report-head">
        <h2 id="weekly-export-title">Расписание на неделю в Excel</h2>
        <p>Книга по шаблону колледжа: на каждом листе одна или две группы, с понедельника по субботу.</p>
      </header>

      <div className="report-block">
        <h3>Неделя</h3>
        <div className="day-nav report-week">
          <Button onClick={() => shiftWeek(-7)} aria-label="Предыдущая неделя">
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
              <path d="M9 2L4 7l5 5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </Button>
          <Button onClick={() => shiftWeek(7)} aria-label="Следующая неделя">
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
              <path d="M5 2l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </Button>
          <span className="report-week-range" aria-live="polite">
            {formatWeekRange(weekStart)} {fromIsoDate(weekStart).getFullYear()}
          </span>
          {weekStart !== defaultWeek() && (
            <Button variant="ghost" onClick={() => setWeekStart(defaultWeek())}>
              Текущая неделя
            </Button>
          )}
        </div>
      </div>

      <div className="report-block">
        <h3>Листы</h3>
        <p className="report-hint">Листы идут в файле в том же порядке. Без названия лист называется кодами своих групп.</p>

        {groups.error ? (
          <Notice tone="error" action={<Button size="sm" onClick={groups.reload}>Повторить</Button>}>
            Не удалось загрузить группы. {groups.error}
          </Notice>
        ) : groups.isLoading && groups.rows.length === 0 ? (
          <Skeleton rows={3} />
        ) : (
          <>
            {draft.sheets.length > 0 ? (
              <ol className="xl-sheets">
                <li className="xl-sheet xl-sheet-head" aria-hidden="true">
                  <span />
                  <span>Первая группа</span>
                  <span>Вторая группа</span>
                  <span>Название листа</span>
                  <span />
                </li>
                {draft.sheets.map((s, i) => {
                  const n = i + 1;
                  const problem = problems.get(s.id);
                  return (
                    <li key={s.id} className={`xl-sheet ${problem ? 'has-problem' : ''}`}>
                      <span className="xl-sheet-no">{n}</span>
                      <select
                        className="select"
                        value={s.first}
                        aria-label={`Лист ${n}, первая группа`}
                        onChange={(e) => draft.updateSheet(s.id, { first: e.target.value })}
                      >
                        <option value="">Выберите</option>
                        {s.first && !knownCodes.has(s.first) && <option value={s.first}>{s.first}</option>}
                        {groupOptions}
                      </select>
                      <select
                        className="select"
                        value={s.second}
                        aria-label={`Лист ${n}, вторая группа`}
                        onChange={(e) => draft.updateSheet(s.id, { second: e.target.value })}
                      >
                        <option value="">Без второй</option>
                        {s.second && !knownCodes.has(s.second) && <option value={s.second}>{s.second}</option>}
                        {groupOptions}
                      </select>
                      <input
                        className="input"
                        value={s.name}
                        maxLength={31}
                        placeholder={sheetGroups(s).join(', ') || 'По кодам групп'}
                        aria-label={`Лист ${n}, название`}
                        onChange={(e) => draft.updateSheet(s.id, { name: e.target.value })}
                      />
                      <Button
                        variant="ghost"
                        size="sm"
                        className="btn-ghost-danger"
                        aria-label={`Убрать лист ${n}${sheetTitle(s) ? `: ${sheetTitle(s)}` : ''}`}
                        onClick={() => draft.removeSheet(s.id)}
                      >
                        Убрать
                      </Button>
                      {problem && <span className="xl-sheet-problem">{problem}</span>}
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p className="xl-empty">
                Листов пока нет. Выберите курс ниже, и его группы встанут по две на лист. Отдельный лист можно добавить вручную.
              </p>
            )}

            <div className="xl-actions">
              <select className="select xl-course" value="" aria-label="Добавить группы курса" onChange={(e) => addCourse(e.target.value)}>
                <option value="">Добавить группы курса</option>
                {courses.map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.label}: {groupsLabel(c.codes.length)}
                  </option>
                ))}
              </select>
              <Button onClick={draft.addSheet}>Добавить лист</Button>
              {draft.sheets.length > 0 && (
                <ConfirmDelete
                  label="Убрать все листы"
                  title="Убрать все листы?"
                  text="Список листов очистится. Подписи и выбранная неделя останутся."
                  onConfirm={draft.clearSheets}
                />
              )}
            </div>
          </>
        )}
      </div>

      <div className="report-block">
        <h3>Подписи</h3>
        <p className="report-hint">Попадают на каждый лист. Запоминаются в этом браузере вместе со списком листов.</p>
        <div className="report-signers">
          {SIGNERS.map((s) => (
            <Field key={s.key} label={s.label} hint={s.hint}>
              <input
                className="input"
                value={draft.signers[s.key]}
                maxLength={200}
                placeholder="И. О. Фамилия"
                onChange={(e) => draft.setSigner(s.key, e.target.value)}
              />
            </Field>
          ))}
        </div>
      </div>

      <footer className="report-foot">
        <Button variant="primary" onClick={download} busy={busy} disabled={blocker != null}>
          {busy ? 'Собираем файл' : 'Скачать Excel'}
        </Button>
        <p className="report-foot-summary" aria-live="polite">
          {blocker ?? (
            <>
              <b>{filename}</b>: {sheetsLabel(draft.sheets.length)}, {groupsLabel(placed.size)}
            </>
          )}
        </p>
        {notice && (
          <div className="report-notice">
            <Notice tone={notice.tone}>{notice.text}</Notice>
          </div>
        )}
      </footer>
    </section>
  );
}
