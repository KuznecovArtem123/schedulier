import type { BellSchedule } from '@/shared/api/types';
import { WEEKDAYS_SHORT, fromIsoDate, weekdayIndex } from '@/shared/lib/date';
import { Button, ConfirmDelete } from '@/shared/ui';
import { dayNames, pairs, type WeekClipboard } from '../model/weekOps';

interface DayBarProps {
  selectedDates: string[];
  selectedLessonCount: number;
  shownLabel: string;
  clipboard: WeekClipboard | null;
  onlyEmpty: boolean;
  bells: BellSchedule[];
  /** id сетки, общей для выбранных дней; '' — у дней разные сетки. */
  selectedBell: string;
  busy: boolean;
  canCopyWeek: boolean;
  onOnlyEmptyChange: (value: boolean) => void;
  onCopy: () => void;
  onClear: () => Promise<void>;
  onPaste: () => void;
  onSetBell: (bellId: number) => void;
  onCopyWeek: () => void;
  onReset: () => void;
}

/** Действия над выбранными в шапке днями. */
export function DayBar(props: DayBarProps) {
  const { selectedDates, clipboard, busy } = props;
  const one = selectedDates.length === 1;

  if (selectedDates.length === 0) {
    return (
      <div className="day-bar" aria-live="polite">
        <p className="day-bar-hint">
          Отметьте дни в шапке, чтобы скопировать, очистить их или сменить сетку звонков. Shift + клик выбирает диапазон.
          {clipboard && ` В буфере: ${clipboard.label}.`}
        </p>
        <Button size="sm" className="day-bar-reset" onClick={props.onCopyWeek} disabled={busy || !props.canCopyWeek}>
          Скопировать неделю на следующую
        </Button>
      </div>
    );
  }

  const names = dayNames(selectedDates);
  return (
    <div className="day-bar is-active" aria-live="polite">
      <span className="day-bar-selection">
        Выбрано: <b>{names}</b>
      </span>
      <div className="day-bar-actions">
        <Button size="sm" onClick={props.onCopy} disabled={busy}>
          Скопировать
        </Button>
        <ConfirmDelete
          onConfirm={props.onClear}
          label={one ? 'Очистить день' : 'Очистить дни'}
          title={`Очистить ${one ? 'день' : 'дни'}: ${props.shownLabel}?`}
          text={`Будут удалены все пары (${props.shownLabel}) за ${names}: ${pairs(props.selectedLessonCount)}. Это действие нельзя отменить.`}
        />
        {clipboard && (
          <span className="day-bar-paste">
            <Button size="sm" variant="primary" onClick={props.onPaste} busy={busy}>
              Вставить с {WEEKDAYS_SHORT[weekdayIndex(fromIsoDate(selectedDates[0]))]}
            </Button>
            <span className="muted">{clipboard.label}</span>
            <label className="check">
              <input type="checkbox" checked={props.onlyEmpty} onChange={(e) => props.onOnlyEmptyChange(e.target.checked)} />
              Только в окна
            </label>
          </span>
        )}
        {props.bells.length > 1 && (
          <label className="day-bar-bell" title="Сетка звонков на выбранные дни — общая для всех групп">
            Звонки
            <select
              className="select"
              value={props.selectedBell}
              disabled={busy}
              onChange={(e) => e.target.value && props.onSetBell(Number(e.target.value))}
            >
              {props.selectedBell === '' && <option value="">разные</option>}
              {props.bells.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                  {b.is_default ? ' (основная)' : ''}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <Button size="sm" variant="ghost" onClick={props.onReset} className="day-bar-reset">
        Снять выделение
      </Button>
    </div>
  );
}
