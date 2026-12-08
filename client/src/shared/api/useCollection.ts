import { useCallback, useEffect, useState } from 'react';
import { useConnection } from './connection';
import { errorMessage } from './http';
import { resource } from './resource';
import type { WithId } from './types';

type Loaded<T> = { key: string; rows: T[]; error: string | null };

/**
 * Загружает список ресурса и даёт мутации, которые сразу обновляют локальный список.
 * Ждёт, пока выяснится источник данных (API или демо).
 */
export function useCollection<T extends WithId>(path: string) {
  const mode = useConnection((s) => s.mode);
  const [version, setVersion] = useState(0);
  const key = `${mode}:${path}:${version}`;
  const [loaded, setLoaded] = useState<Loaded<T> | null>(null);

  useEffect(() => {
    if (mode === 'checking') return;
    let cancelled = false;
    resource
      .list<T>(path)
      .then((rows) => !cancelled && setLoaded({ key, rows, error: null }))
      .catch((e) => !cancelled && setLoaded({ key, rows: [], error: errorMessage(e) }));
    return () => {
      cancelled = true;
    };
  }, [key, mode, path]);

  const isLoading = !loaded || loaded.key !== key;
  // Пока идёт перезагрузка, показываем прежние строки, чтобы таблица не мигала.
  const rows = loaded?.rows ?? [];

  const patchRows = (fn: (rows: T[]) => T[]) =>
    setLoaded((prev) => (prev ? { ...prev, rows: fn(prev.rows) } : prev));

  const create = async (body: Omit<T, 'id'>) => {
    const created = await resource.create<T>(path, body);
    patchRows((list) => [...list, created]);
    return created;
  };

  const update = async (id: number, patch: Partial<T>) => {
    const updated = await resource.update<T>(path, id, patch);
    patchRows((list) => list.map((r) => (r.id === id ? updated : r)));
    return updated;
  };

  const remove = async (id: number) => {
    await resource.remove(path, id);
    patchRows((list) => list.filter((r) => r.id !== id));
  };

  const reload = useCallback(() => setVersion((v) => v + 1), []);

  return {
    rows,
    isLoading,
    error: isLoading ? null : (loaded?.error ?? null),
    create,
    update,
    remove,
    reload,
  };
}

export function byId<T extends WithId>(rows: T[]): Map<number, T> {
  return new Map(rows.map((r) => [r.id, r]));
}
