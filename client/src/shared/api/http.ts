const BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? '';
export const API_PREFIX = `${BASE}/api/v1`;

export class ApiError extends Error {
  readonly status: number;
  readonly detail: string;

  constructor(status: number, detail: string) {
    super(translateDetail(status, detail));
    this.status = status;
    this.detail = detail;
  }
}

// Сервер отвечает по-английски; пользователю показываем понятный текст.
const DETAILS: Record<string, string> = {
  'group has an overlapping lesson': 'У группы уже есть занятие в это время. Выберите другую пару или подгруппу.',
  'teacher has an overlapping lesson': 'Преподаватель уже ведёт занятие в это время.',
  'timeslot not found': 'Такой пары нет в сетке звонков.',
  'lesson not found': 'Занятие не найдено — возможно, его уже удалили.',
  'record conflicts with existing data or references a missing record':
    'Такая запись уже есть или ссылается на удалённые данные. Проверьте уникальные поля.',
  'record is still referenced by other data':
    'Запись используется в других данных. Сначала удалите или измените связанные записи.',
  'workload not found': 'Строка нагрузки не найдена.',
  'workload references a missing period': 'В нагрузке указан несуществующий учебный период.',
};

function translateDetail(status: number, detail: string): string {
  if (DETAILS[detail]) return DETAILS[detail];
  if (detail.includes('timeslot') && status === 409) {
    return 'Этот слот уже используется в расписании. Для новой сетки звонков создайте новый слот.';
  }
  if (status === 422) return 'Сервер не принял данные: проверьте заполнение полей.';
  if (status >= 500) return 'Сервер не смог обработать запрос. Попробуйте ещё раз.';
  return detail || `Ошибка ${status}`;
}

async function readDetail(response: Response): Promise<string> {
  try {
    const body = await response.json();
    if (typeof body?.detail === 'string') return body.detail;
    if (Array.isArray(body?.detail)) {
      return body.detail.map((d: { msg?: string }) => d.msg).filter(Boolean).join('; ');
    }
  } catch {
    // тело не JSON
  }
  return response.statusText;
}

export async function http<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(path.startsWith('http') ? path : `${API_PREFIX}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  });
  if (!response.ok) {
    throw new ApiError(response.status, await readDetail(response));
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export async function probeHealth(signal?: AbortSignal): Promise<boolean> {
  try {
    const response = await fetch(`${BASE}/health`, { signal });
    if (!response.ok) return false;
    const body = await response.json();
    return body?.status === 'ok';
  } catch {
    return false;
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return 'Неизвестная ошибка';
}
