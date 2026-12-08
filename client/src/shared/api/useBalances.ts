import { useEffect, useState } from 'react';
import { errorMessage } from './http';
import { workloadApi } from './resource';
import type { Workload, WorkloadBalance } from './types';

/**
 * Баланс выполнения для каждой строки нагрузки.
 * refreshKey меняют после правок плана или расписания, чтобы пересчитать часы.
 */
export function useBalances(rows: Workload[], refreshKey: number | string = 0) {
  const ids = rows.map((r) => r.id).join(',');
  const key = `${refreshKey}:${ids}`;
  const [state, setState] = useState<{ key: string; map: Record<number, WorkloadBalance>; error: string | null }>({
    key: '',
    map: {},
    error: null,
  });

  useEffect(() => {
    if (!ids) return;
    let cancelled = false;
    const list = ids.split(',').map(Number);
    Promise.all(list.map((id) => workloadApi.balance(id)))
      .then((results) => {
        if (!cancelled) setState({ key, map: Object.fromEntries(results.map((b) => [b.workload_id, b])), error: null });
      })
      .catch((e) => !cancelled && setState((s) => ({ ...s, key, error: errorMessage(e) })));
    return () => {
      cancelled = true;
    };
  }, [key, ids]);

  return { balances: state.map, error: state.error, isLoading: state.key !== key && Boolean(ids) };
}
