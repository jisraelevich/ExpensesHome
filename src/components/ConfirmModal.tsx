import { useEffect, useState } from 'react';
import Modal from './Modal';

interface ConfirmModalProps {
  isOpen: boolean;
  title: string;
  message: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Red confirm button, for destructive actions (delete) */
  danger?: boolean;
  /** Single-button mode (used for notices/errors) */
  hideCancel?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

/**
 * In-app confirmation dialog (replaces the browser's window.confirm).
 * Cancel is focused by default and Esc cancels, so a stray Enter never deletes anything.
 */
export default function ConfirmModal({
  isOpen,
  title,
  message,
  confirmLabel = 'Accept',
  cancelLabel = 'Cancel',
  danger = false,
  hideCancel = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, busy, onCancel]);

  const handleConfirm = async () => {
    setBusy(true);
    try {
      await onConfirm();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal isOpen={isOpen} title={title} onClose={busy ? () => undefined : onCancel} size="small">
      <div style={{ fontSize: '14px', color: '#333', marginBottom: '20px', lineHeight: 1.5 }}>{message}</div>
      <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
        {!hideCancel && (
          <button
            type="button"
            className="button button-secondary"
            onClick={onCancel}
            disabled={busy}
            autoFocus
            style={{ minWidth: '96px' }}
          >
            {cancelLabel}
          </button>
        )}
        <button
          type="button"
          className={`button ${danger ? 'button-danger' : 'button-primary'}`}
          onClick={handleConfirm}
          disabled={busy}
          autoFocus={hideCancel}
          style={{ minWidth: '96px' }}
        >
          {busy ? '...' : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
