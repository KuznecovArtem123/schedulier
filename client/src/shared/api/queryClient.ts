import { QueryClient, useQueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

export const queryKeys = {
  list: (path: string) => ['list', path] as const,
  schedule: ['schedule'] as const,
  week: (dates: string[], groupIds: number[]) => ['schedule', 'week', dates, groupIds] as const,
  lessonTeachers: (lessonId: number) => ['schedule', 'lesson-teachers', lessonId] as const,
  balances: ['schedule', 'balance'] as const,
  balance: (workloadId: number) => ['schedule', 'balance', workloadId] as const,
};

/** Сбросить всё, что зависит от расписания */
export function useInvalidateSchedule() {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: queryKeys.schedule });
}

/** Пересчитать баланс нагрузки */
export function useInvalidateBalances() {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: queryKeys.balances });
}
