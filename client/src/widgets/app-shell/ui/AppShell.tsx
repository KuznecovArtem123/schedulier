import { useEffect, type ReactNode } from 'react';
import { useConnection } from '@/shared/api/connection';
import { Link, usePath } from '@/shared/lib/router';
import './AppShell.css';

const NAV = [
  { to: '/', label: 'Неделя', match: (p: string) => p === '/' },
  { to: '/day', label: 'День', match: (p: string) => p.startsWith('/day') },
  { to: '/workload', label: 'Нагрузка', match: (p: string) => p.startsWith('/workload') },
  { to: '/teachers', label: 'Преподаватели', match: (p: string) => p.startsWith('/teachers') },
  { to: '/catalog', label: 'Справочники', match: (p: string) => p.startsWith('/catalog') },
];

function ConnectionStatus() {
  const mode = useConnection((s) => s.mode);
  const probe = useConnection((s) => s.probe);

  if (mode === 'checking') {
    return <span className="conn conn-checking">Подключаемся к API</span>;
  }
  if (mode === 'api') {
    return (
      <span className="conn conn-api" title="Данные загружаются с сервера">
        API подключено
      </span>
    );
  }
  return (
    <span className="conn conn-demo">
      <span title="Сервер не ответил на /health. Изменения хранятся до перезагрузки страницы.">Демо-данные</span>
      <button type="button" onClick={() => probe()}>
        Проверить снова
      </button>
    </span>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const path = usePath();
  const probe = useConnection((s) => s.probe);

  useEffect(() => {
    probe();
  }, [probe]);

  return (
    <div className="shell">
      <header className="topbar">
        <Link to="/" className="wordmark" aria-label="Расписание ИНЭБ, на главную">
          <span className="wordmark-org">ИНЭБ</span>
          <span className="wordmark-app">Расписание</span>
        </Link>

        <nav className="topnav" aria-label="Разделы">
          {NAV.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className={item.match(path) ? 'is-active' : undefined}
              aria-current={item.match(path) ? 'page' : undefined}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <ConnectionStatus />
      </header>
      <main className="shell-main">{children}</main>
    </div>
  );
}
