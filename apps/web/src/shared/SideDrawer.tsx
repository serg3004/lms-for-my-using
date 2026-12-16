import { useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { Dialog } from './ui.js';

type SideDrawerProps = {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  /** Tabs or a summary row under the title. */
  header?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
};

/**
 * Stage 27.3: the right-hand panel of the reference (the course, the person, the assignment open beside the list).
 * It is a modal dialog docked to the right edge, so focus is trapped, Escape and a click on the dim area close it
 * and focus returns to the button that opened it.
 */
export function SideDrawer({ open, onClose, title, header, footer, children }: SideDrawerProps) {
  const { t } = useTranslation();
  const titleId = useId();
  return (
    <Dialog className="side-drawer" labelledBy={titleId} onClose={onClose} open={open}>
      <div className="side-drawer__head">
        <h2 id={titleId}>{title}</h2>
        <button aria-label={t('common.drawer.close', 'Close panel')} className="side-drawer__close" onClick={onClose} type="button">✕</button>
      </div>
      {header ? <div className="side-drawer__sub">{header}</div> : null}
      <div className="side-drawer__body">{children}</div>
      {footer ? <div className="side-drawer__foot">{footer}</div> : null}
    </Dialog>
  );
}
