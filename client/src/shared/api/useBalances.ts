import { useEffect, useState } from 'react';
import { useConnection } from './connection';
import { errorMessage } from './http';
import { workloadApi } from './resource';
import type { Workload, WorkloadBalance } from './types';

/**
 * Баланс выполнения для каждой строки нагрузки.
 * refreshKey меняют после правок расписания, чтобы пересчитать проведённые часы.
 */
export function useBalances(rows: Workload[], refreshKey: number | string = 0) {
  const mode = useConnection((s) => s.mode);
  const ids = rows.map((r) => r.id).join(',');
  // Изменение плана в строке тоже влияет на баланс — учитываем его в ключе.
  const fingerprint = rows
    .map(
      (r) =>
        `${r.id}:${r.plan_lectures}-${r.plan_practices}-${r.plan_labs}-${r.plan_consultations}-${r.plan_educational_practice}-${r.plan_industrial_practice}:${r.teacher_id}:${r.group_id}:${r.discipline_id}:${r.academic_period_id}`,
    )
    .join('|');
  const key = `${mode}:${refreshKey}:${fingerprint}`;
  const [state, setState] = useState<{ key: string; map: Record<number, WorkloadBalance>; error: string | null }>({
    key: '',
    map: {},
    error: null,
  });

  useEffect(() => {
    if (mode === 'checking' || !ids) return;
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
  }, [key, mode, ids]);

  return { balances: state.map, error: state.error, isLoading: state.key !== key && Boolean(ids) };
}
