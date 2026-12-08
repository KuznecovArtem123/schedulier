import { useEffect, type ReactNode } from 'react';
import './SidePanel.css';

interface SidePanelProps {
  title: string;
  subtitle?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}

export function SidePanel({ title, subtitle, onClose, children, footer }: SidePanelProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <aside className="side-panel" aria-label={title}>
      <header className="side-panel-header">
        <div>
          <h2>{title}</h2>
          {subtitle && <p className="side-panel-subtitle">{subtitle}</p>}
        </div>
        <button type="button" className="side-panel-close" onClick={onClose} aria-label="Закрыть панель">
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
            <path d="M2 2l10 10M12 2L2 12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
      </header>

      <div className="side-panel-body">{children}</div>
      {footer && <footer className="side-panel-footer">{footer}</footer>}
    </aside>
  );
}
