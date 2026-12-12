import type { ReactNode } from 'react';
import { usePath } from '@/shared/lib/router';
import { Link } from '@/shared/ui';
import './AppShell.css';

const NAV = [
  { to: '/', label: 'Расписание', match: (p: string) => p === '/' },
  { to: '/workload', label: 'Нагрузка', match: (p: string) => p.startsWith('/workload') },
  { to: '/teachers', label: 'Преподаватели', match: (p: string) => p.startsWith('/teachers') },
  { to: '/reports', label: 'Отчёты', match: (p: string) => p.startsWith('/reports') },
  { to: '/catalog', label: 'Справочники', match: (p: string) => p.startsWith('/catalog') },
];

export function AppShell({ children }: { children: ReactNode }) {
  const path = usePath();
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
      </header>
      <main className="shell-main">{children}</main>
    </div>
  );
}
