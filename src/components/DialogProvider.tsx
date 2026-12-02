import { createContext, ReactNode, useCallback, useContext, useMemo, useState } from 'react';
import ConfirmModal from './ConfirmModal';

export interface ConfirmOptions {
  title?: string;
  message: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Red confirm button, for destructive actions */
  danger?: boolean;
}

interface DialogApi {
  /** In-app replacement for window.confirm. Resolves true on Accept, false on Cancel/Esc. */
  confirm: (options: ConfirmOptions | string) => Promise<boolean>;
  /** In-app replacement for window.alert. Resolves when the user closes it. */
  alert: (message: ReactNode, title?: string) => Promise<void>;
}

type DialogRequest =
  | { kind: 'confirm'; options: ConfirmOptions; resolve: (value: boolean) => void }
  | { kind: 'alert'; message: ReactNode; title: string; resolve: () => void };

const DialogContext = createContext<DialogApi | null>(null);

export function useDialog(): DialogApi {
  const api = useContext(DialogContext);
  if (!api) throw new Error('useDialog must be used inside <DialogProvider>');
  return api;
}

/** Renders one dialog at a time (extra requests wait in a queue). */
export function DialogProvider({ children }: { children: ReactNode }) {
  const [queue, setQueue] = useState<DialogRequest[]>([]);

  const confirm = useCallback(
    (options: ConfirmOptions | string) =>
      new Promise<boolean>((resolve) => {
        const opts = typeof options === 'string' ? { message: options } : options;
        setQueue((q) => [...q, { kind: 'confirm', options: opts, resolve }]);
      }),
    []
  );

  const alert = useCallback(
    (message: ReactNode, title = 'Notice') =>
      new Promise<void>((resolve) => {
        setQueue((q) => [...q, { kind: 'alert', message, title, resolve }]);
      }),
    []
  );

  const api = useMemo(() => ({ confirm, alert }), [confirm, alert]);

  const current = queue[0];
  const close = (result: boolean) => {
    if (!current) return;
    if (current.kind === 'confirm') current.resolve(result);
    else current.resolve();
    setQueue((q) => q.slice(1));
  };

  return (
    <DialogContext.Provider value={api}>
      {children}
      {current && current.kind === 'confirm' && (
        <ConfirmModal
          isOpen
          title={current.options.title ?? 'Confirm'}
          message={current.options.message}
          confirmLabel={current.options.confirmLabel}
          cancelLabel={current.options.cancelLabel}
          danger={current.options.danger}
          onConfirm={() => close(true)}
          onCancel={() => close(false)}
        />
      )}
      {current && current.kind === 'alert' && (
        <ConfirmModal
          isOpen
          title={current.title}
          message={current.message}
          confirmLabel="OK"
          hideCancel
          onConfirm={() => close(true)}
          onCancel={() => close(false)}
        />
      )}
    </DialogContext.Provider>
  );
}
