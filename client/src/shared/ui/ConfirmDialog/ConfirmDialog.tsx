import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Button } from '../controls';
import './ConfirmDialog.css';

interface ConfirmDialogProps {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  /** Красная кнопка подтверждения — для удаления. */
  danger?: boolean;
  onConfirm: () => Promise<void> | void;
  onClose: () => void;
}

/**
 * Модальное подтверждение на нативном <dialog>: фон, Esc и фокус внутри окна даёт браузер.
 * Рендерите только когда окно нужно показать.
 */
export function ConfirmDialog({ title, children, confirmLabel, danger, onConfirm, onClose }: ConfirmDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    ref.current?.showModal();
  }, []);

  const confirm = async () => {
    setBusy(true);
    try {
      await onConfirm();
    } finally {
      setBusy(false);
    }
  };

  return (
    <dialog
      ref={ref}
      className="confirm-dialog"
      aria-labelledby={titleId}
      onClose={onClose}
      // Клик по затемнению (вне окна) закрывает диалог.
      onClick={(e) => e.target === ref.current && !busy && onClose()}
    >
      <h2 id={titleId}>{title}</h2>
      <div className="confirm-dialog-body">{children}</div>
      <div className="confirm-dialog-actions">
        <Button variant="ghost" onClick={onClose} disabled={busy}>
          Отмена
        </Button>
        <Button variant={danger ? 'danger' : 'primary'} onClick={confirm} busy={busy} autoFocus>
          {confirmLabel}
        </Button>
      </div>
    </dialog>
  );
}

interface ConfirmDeleteProps {
  onConfirm: () => Promise<void> | void;
  /** Текст кнопки и кнопки подтверждения в окне. */
  label?: string;
  title?: string;
  text?: ReactNode;
}

/** Кнопка удаления, которая сначала спрашивает подтверждение в окне. */
export function ConfirmDelete({ onConfirm, label = 'Удалить', title, text }: ConfirmDeleteProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="ghost" size="sm" className="btn-ghost-danger" onClick={() => setOpen(true)}>
        {label}
      </Button>
      {open && (
        <ConfirmDialog
          title={title ?? `${label}?`}
          confirmLabel={label}
          danger
          onConfirm={async () => {
            try {
              await onConfirm();
            } finally {
              setOpen(false);
            }
          }}
          onClose={() => setOpen(false)}
        >
          {text ?? 'Это действие нельзя отменить.'}
        </ConfirmDialog>
      )}
    </>
  );
}
