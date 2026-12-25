import { useId, useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { LineIcon } from './lineIcons.js';
import { Button, Dialog } from './ui.js';

type ConfirmDialogProps = {
  open: boolean; title: string; message: ReactNode; onConfirm: () => void; onCancel: () => void;
  confirmLabel?: string; cancelLabel?: string; danger?: boolean; busy?: boolean;
};

/** A question the person answers with «Отмена» or the confirming button, in the window of the reference. */
export function ConfirmDialog({ open, title, message, onConfirm, onCancel, confirmLabel = 'Confirm', cancelLabel = 'Cancel', danger, busy }: ConfirmDialogProps) {
  const { t } = useTranslation();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const messageId = useId();

  return <Dialog className="ds-window" describedBy={messageId} initialFocusRef={cancelRef} labelledBy={titleId} onClose={onCancel} open={open}>
    <header className="ds-window__head">
      <h2 id={titleId}>{title}</h2>
      <button aria-label={t('common.close', 'Close')} className="ds-window__close" disabled={busy} onClick={onCancel} type="button"><LineIcon name="x" size={18} /></button>
    </header>
    <div className="ds-window__body" id={messageId}>{message}</div>
    <footer className="ds-window__foot">
      <button className="ds-button ds-button--secondary ds-button--md" disabled={busy} onClick={onCancel} ref={cancelRef} type="button">{cancelLabel}</button>
      <Button aria-busy={busy || undefined} disabled={busy} onClick={onConfirm} variant={danger ? 'danger' : 'primary'}>{confirmLabel}</Button>
    </footer>
  </Dialog>;
}
