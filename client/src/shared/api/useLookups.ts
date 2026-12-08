import { useEffect, useState } from 'react';
import { errorMessage } from './http';
import { resource } from './resource';
import type { WithId } from './types';

type Lookups = Record<string, WithId[]>;

/** Параллельно загружает несколько справочников для подписей и выпадающих списков. */
export function useLookups(paths: string[]) {
  const key = paths.join('|');
  const [state, setState] = useState<{ key: string; data: Lookups; error: string | null } | null>(null);

  useEffect(() => {
    let cancelled = false;
    const list = key ? key.split('|') : [];
    Promise.all(list.map((p) => resource.list<WithId>(p)))
      .then((results) => {
        if (cancelled) return;
        setState({ key, data: Object.fromEntries(list.map((p, i) => [p, results[i]])), error: null });
      })
      .catch((e) => !cancelled && setState({ key, data: {}, error: errorMessage(e) }));
    return () => {
      cancelled = true;
    };
  }, [key]);

  const ready = state?.key === key;
  return {
    lookups: state?.data ?? {},
    isLoading: !ready,
    error: ready ? (state?.error ?? null) : null,
  };
}
