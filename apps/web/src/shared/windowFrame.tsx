import { type ReactNode, type RefObject, useId, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { LineIcon } from './lineIcons.js';
import { Dialog } from './ui.js';

const FIRST_FIELD = 'input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]):not([type=range]):not(:disabled):not([readonly]), textarea:not(:disabled):not([readonly]), select:not(:disabled)';
const MAIN_BUTTON = '.ds-button--primary:not(:disabled), .ds-button--danger:not(:disabled)';

type WindowFrameProps = {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  /** Buttons of the bottom row (the reference keeps them in a tinted strip, the main one on the right). */
  footer?: ReactNode;
  /** 860 px instead of 560. */
  wide?: boolean;
  /** Icon buttons of the title row, before the close button. */
  headerActions?: ReactNode;
  className?: string;
  initialFocusRef?: RefObject<HTMLElement | null>;
  /** A window whose fields all have values starts on its main button instead of the first field. */
  startOnButton?: boolean;
  children: ReactNode;
};

/**
 * The frame of a window like the reference: a blurred backdrop, a title with a close button, a body that scrolls and a tinted row of buttons.
 * Windows of the app are put into it one by one (plan 28); the content stays the window's own.
 */
export function WindowFrame({ open, onClose, title, footer, wide, headerActions, className, initialFocusRef, startOnButton, children }: WindowFrameProps) {
  const { t } = useTranslation();
  const titleId = useId();
  const footRef = useRef<HTMLElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  // The reference starts in the first field of the window; without one the focus stays on the main button of the bottom row (not on the close cross).
  const startFocus = useMemo<RefObject<HTMLElement | null>>(() => ({ current: { focus: () => ((startOnButton ? null : bodyRef.current?.querySelector<HTMLElement>(FIRST_FIELD)) ?? footRef.current?.querySelector<HTMLElement>(MAIN_BUTTON))?.focus() } as HTMLElement }), [startOnButton]);
  return (
    <Dialog className={['ds-window', wide ? 'ds-window--wide' : '', className].filter(Boolean).join(' ')} initialFocusRef={initialFocusRef ?? startFocus} labelledBy={titleId} onClose={onClose} open={open}>
      <header className="ds-window__head">
        <h2 id={titleId}>{title}</h2>
        {headerActions}
        <button aria-label={t('common.close', 'Close')} className="ds-window__close" onClick={onClose} type="button"><LineIcon name="x" size={18} /></button>
      </header>
      <div className="ds-window__body" ref={bodyRef}>{children}</div>
      {footer ? <footer className="ds-window__foot" ref={footRef}>{footer}</footer> : null}
    </Dialog>
  );
}
