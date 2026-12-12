const BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? '';
export const API_PREFIX = `${BASE}/api/v1`;

export class ApiError extends Error {
  readonly status: number;
  /** Код ошибки сервера (app/core/errors.py); null — ответ без кода, например 422 от FastAPI. */
  readonly code: string | null;
  readonly detail: string;

  constructor(status: number, code: string | null, detail: string) {
    super(userMessage(status, code, detail));
    this.status = status;
    this.code = code;
    this.detail = detail;
  }
}

const MESSAGES: Record<string, string> = {
  group_overlap: 'У группы уже есть занятие в это время. Выберите другую пару или подгруппу.',
  teacher_overlap: 'Преподаватель уже ведёт занятие в это время.',
  timeslot_not_found: 'Такой пары нет в сетке звонков.',
  timeslot_in_use: 'Этот слот уже используется в расписании. Для новой сетки звонков создайте новый слот.',
  lesson_not_found: 'Занятие не найдено — возможно, его уже удалили.',
  lesson_timeslot_missing: 'Занятие ссылается на пару, которой больше нет в сетке звонков.',
  no_bell_schedule: 'Не задана сетка звонков: отметьте основную сетку в справочниках.',
  workload_period_missing: 'В нагрузке указан несуществующий учебный период.',
  not_found: 'Запись не найдена — возможно, её уже удалили.',
  integrity: 'Такая запись уже есть или ссылается на удалённые данные. Проверьте уникальные поля.',
  in_use: 'Запись используется в других данных. Сначала удалите или измените связанные записи.',
  group_not_found: 'Одной из групп больше нет в справочнике. Уберите её из листов.',
  invalid_sheet_name: 'Название листа длиннее 31 символа — Excel такое не примет.',
  duplicate_sheet_name: 'Названия листов повторяются. Excel требует, чтобы они были разными.',
  too_many_lessons: 'В шаблоне помещается до семи пар в день. Уберите лишние пары у выбранных групп.',
};

function userMessage(status: number, code: string | null, detail: string): string {
  if (code && MESSAGES[code]) return MESSAGES[code];
  if (status === 422) return 'Сервер не принял данные: проверьте заполнение полей.';
  if (status >= 500) return 'Сервер не смог обработать запрос. Попробуйте ещё раз.';
  return detail || `Ошибка ${status}`;
}

async function readError(response: Response): Promise<{ code: string | null; detail: string }> {
  try {
    const body = await response.json();
    const code = typeof body?.code === 'string' ? body.code : null;
    if (typeof body?.detail === 'string') return { code, detail: body.detail };
    if (Array.isArray(body?.detail)) {
      return { code, detail: body.detail.map((d: { msg?: string }) => d.msg).filter(Boolean).join('; ') };
    }
  } catch {
    // тело не JSON
  }
  return { code: null, detail: response.statusText };
}

async function request(path: string, init: RequestInit): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(path.startsWith('http') ? path : `${API_PREFIX}${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...(init.headers ?? {}) },
    });
  } catch {
    throw new Error('Нет связи с сервером. Проверьте, что API запущено.');
  }
  if (!response.ok) {
    const { code, detail } = await readError(response);
    throw new ApiError(response.status, code, detail);
  }
  return response;
}

export async function http<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await request(path, init);
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return 'Неизвестная ошибка';
}

export async function httpFile(path: string, init: RequestInit, fallbackName: string): Promise<{ blob: Blob; filename: string }> {
  const response = await request(path, init);
  const disposition = response.headers.get('Content-Disposition') ?? '';
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1];
  return { blob: await response.blob(), filename: encoded ? decodeURIComponent(encoded) : fallbackName };
}
