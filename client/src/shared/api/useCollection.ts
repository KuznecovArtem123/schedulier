import { useQuery, useQueryClient } from '@tanstack/react-query';
import { errorMessage } from './http';
import { queryKeys } from './queryClient';
import { resource } from './resource';
import type { WithId } from './types';

const NO_ROWS: never[] = [];

/**
 * Список ресурса из общего кэша и мутации, которые сразу обновляют этот кэш.
 * Один и тот же путь на разных страницах — одна запись в кэше и один запрос.
 */
export function useCollection<T extends WithId>(path: string) {
  const client = useQueryClient();
  const key = queryKeys.list(path);
  const query = useQuery({ queryKey: key, queryFn: () => resource.list<T>(path) });

  const patchRows = (fn: (rows: T[]) => T[]) => client.setQueryData<T[]>(key, (rows) => (rows ? fn(rows) : rows));

  const create = async (body: Omit<T, 'id'>) => {
    const created = await resource.create<T>(path, body);
    patchRows((rows) => [...rows, created]);
    return created;
  };

  const update = async (id: number, patch: Partial<T>) => {
    const updated = await resource.update<T>(path, id, patch);
    patchRows((rows) => rows.map((r) => (r.id === id ? updated : r)));
    return updated;
  };

  const remove = async (id: number) => {
    await resource.remove(path, id);
    patchRows((rows) => rows.filter((r) => r.id !== id));
  };

  return {
    rows: query.data ?? (NO_ROWS as T[]),
    /** Данных ещё нет совсем; при фоновой перезагрузке показываются прежние строки. */
    isLoading: query.isPending,
    error: query.error ? errorMessage(query.error) : null,
    create,
    update,
    remove,
    reload: () => void query.refetch(),
  };
}

export function byId<T extends WithId>(rows: T[]): Map<number, T> {
  return new Map(rows.map((r) => [r.id, r]));
}
