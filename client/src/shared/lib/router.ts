import { useSyncExternalStore } from 'react';

// Hash-роутер: #/path?key=value

function subscribe(callback: () => void) {
  window.addEventListener('hashchange', callback);
  return () => window.removeEventListener('hashchange', callback);
}

function currentHash(): string {
  return window.location.hash.replace(/^#/, '');
}

function splitHash(hash: string): [path: string, query: string] {
  const [path, query = ''] = hash.split('?');
  return [path.startsWith('/') ? path : '/', query];
}

function useHash(): string {
  return useSyncExternalStore(subscribe, currentHash, () => '');
}

export function usePath(): string {
  return splitHash(useHash())[0];
}

export function useSearchParams(): URLSearchParams {
  return new URLSearchParams(splitHash(useHash())[1]);
}

/** Меняет параметры текущего адреса; null удаляет параметр. */
export function setSearchParams(changes: Record<string, string | number | null>) {
  const [path, query] = splitHash(currentHash());
  const params = new URLSearchParams(query);
  for (const [key, value] of Object.entries(changes)) {
    if (value == null) params.delete(key);
    else params.set(key, String(value));
  }
  const search = params.toString();
  navigate(search ? `${path}?${search}` : path);
}

export function navigate(path: string) {
  window.location.hash = path;
}
