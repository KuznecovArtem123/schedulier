import { useQueries } from '@tanstack/react-query';
import { errorMessage } from './http';
import { queryKeys } from './queryClient';
import { resource } from './resource';
import type { WithId } from './types';

/** Несколько справочников для подписей и выпадающих списков; кэш общий с useCollection. */
export function useLookups(paths: string[]) {
  const results = useQueries({
    queries: paths.map((path) => ({ queryKey: queryKeys.list(path), queryFn: () => resource.list<WithId>(path) })),
  });
  const failed = results.find((r) => r.error);
  return {
    lookups: Object.fromEntries(paths.map((path, i) => [path, results[i].data ?? []])) as Record<string, WithId[]>,
    isLoading: results.some((r) => r.isPending),
    error: failed ? errorMessage(failed.error) : null,
  };
}
