import type { WithId } from '@/shared/api/types';

export type FieldKind = 'text' | 'number' | 'bool' | 'date' | 'time' | 'ref';

export interface FieldDef {
  key: string;
  label: string;
  kind: FieldKind;
  /** Для kind = 'ref': путь справочника, из которого выбирается значение. */
  ref?: string;
  /** Поле может быть пустым (null на сервере). */
  optional?: boolean;
  /** Показывать ли колонку в таблице (по умолчанию да). */
  inTable?: boolean;
  placeholder?: string;
  hint?: string;
  defaultValue?: string | number | boolean;
  /** Подпись для булева значения в таблице. */
  boolLabels?: [on: string, off: string];
  align?: 'right';
}

export interface ResourceDef {
  slug: string;
  path: string;
  title: string;
  /** Описание раздела: одно предложение о том, где используются записи. */
  description: string;
  /** «Добавить группу», «Новая группа» — винительный и именительный падеж. */
  addLabel: string;
  newTitle: string;
  fields: FieldDef[];
  rowTitle: (row: WithId & Record<string, unknown>) => string;
  sort?: (a: WithId & Record<string, unknown>, b: WithId & Record<string, unknown>) => number;
  /** Подсказка над формой редактирования. */
  editNote?: string;
  /** Действие сразу над всеми записями: кнопка в шапке и окно подтверждения. */
  bulkAction?: { label: string; confirmTitle: string; confirmText: string; run: () => Promise<unknown> };
}
