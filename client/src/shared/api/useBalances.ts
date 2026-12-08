import { useQueries } from '@tanstack/react-query';
import { errorMessage } from './http';
import { queryKeys } from './queryClient';
import { workloadApi } from './resource';
import type { Workload, WorkloadBalance } from './types';

/**
 * Баланс выполнения для каждой строки нагрузки. Пересчёт — через useInvalidateSchedule
 * (после правок расписания) или useInvalidateBalances (после правки плана).
 */
export function useBalances(rows: Workload[]) {
  const results = useQueries({
    queries: rows.map((r) => ({ queryKey: queryKeys.balance(r.id), queryFn: () => workloadApi.balance(r.id) })),
  });
  const balances: Record<number, WorkloadBalance> = {};
  for (const r of results) if (r.data) balances[r.data.workload_id] = r.data;
  const failed = results.find((r) => r.error);
  return {
    balances,
    error: failed ? errorMessage(failed.error) : null,
    isLoading: results.some((r) => r.isPending),
  };
}
