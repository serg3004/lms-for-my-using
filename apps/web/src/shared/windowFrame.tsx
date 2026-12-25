import { type ReactNode, type RefObject, useId, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { LineIcon } from './lineIcons.js';
import { Dialog } from './ui.js';

type WindowFrameProps = {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  /** Buttons of the bottom row (the reference keeps them in a tinted strip, the main one on the right). */
  footer?: ReactNode;
  /** 860 px instead of 560. */
  wide?: boolean;
  className?: string;
  initialFocusRef?: RefObject<HTMLElement | null>;
  children: ReactNode;
};

/**
 * The frame of a window like the reference: a blurred backdrop, a title with a close button, a body that scrolls and a tinted row of buttons.
 * Windows of the app are put into it one by one (plan 28); the content stays the window's own.
 */
export function WindowFrame({ open, onClose, title, footer, wide, className, initialFocusRef, children }: WindowFrameProps) {
  const { t } = useTranslation();
  const titleId = useId();
  const footRef = useRef<HTMLElement>(null);
  // Without a field to start in, the reference leaves the focus on the main button of the bottom row (not on the close cross).
  const footFocus = useMemo<RefObject<HTMLElement | null>>(() => ({ current: { focus: () => footRef.current?.querySelector<HTMLElement>('.ds-button--primary:not(:disabled), .ds-button--danger:not(:disabled)')?.focus() } as HTMLElement }), []);
  return (
    <Dialog className={['ds-window', wide ? 'ds-window--wide' : '', className].filter(Boolean).join(' ')} initialFocusRef={initialFocusRef ?? footFocus} labelledBy={titleId} onClose={onClose} open={open}>
      <header className="ds-window__head">
        <h2 id={titleId}>{title}</h2>
        <button aria-label={t('common.close', 'Close')} className="ds-window__close" onClick={onClose} type="button"><LineIcon name="x" size={18} /></button>
      </header>
      <div className="ds-window__body">{children}</div>
      {footer ? <footer className="ds-window__foot" ref={footRef}>{footer}</footer> : null}
    </Dialog>
  );
}
