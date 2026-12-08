import { create } from 'zustand';
import { probeHealth } from './http';

export type ConnectionMode = 'checking' | 'api' | 'demo';

interface ConnectionState {
  mode: ConnectionMode;
  checkedAt: number | null;
  probe: () => Promise<void>;
}

/**
 * Источник данных для страниц, которые уже работают с API.
 * Если бэкенд не отвечает, страницы переключаются на демо-данные в памяти,
 * чтобы интерфейсом можно было пользоваться и без запущенного сервера.
 */
export const useConnection = create<ConnectionState>()((set) => ({
  mode: 'checking',
  checkedAt: null,
  probe: async () => {
    set({ mode: 'checking' });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    const ok = await probeHealth(controller.signal);
    clearTimeout(timer);
    set({ mode: ok ? 'api' : 'demo', checkedAt: Date.now() });
  },
}));

export function getMode(): ConnectionMode {
  return useConnection.getState().mode;
}
