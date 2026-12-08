import { useSyncExternalStore } from 'react';

// Минимальный hash-роутер: приложение раздаётся как статика, серверных маршрутов нет.

function subscribe(callback: () => void) {
  window.addEventListener('hashchange', callback);
  return () => window.removeEventListener('hashchange', callback);
}

function currentPath(): string {
  const raw = window.location.hash.replace(/^#/, '');
  return raw.startsWith('/') ? raw : '/';
}

export function usePath(): string {
  return useSyncExternalStore(subscribe, currentPath, () => '/');
}

export function navigate(path: string) {
  window.location.hash = path;
}
