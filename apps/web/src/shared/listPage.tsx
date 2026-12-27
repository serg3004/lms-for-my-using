import { useEffect, useRef, type ReactElement, type ReactNode } from 'react';
import type { TFunction } from 'i18next';

import type { AsyncDataState } from './asyncData.js';
import { PageState } from './ui.js';

/*
 * Stage 28.29.2: the parts every list page of the app repeats, in one place.
 * `renderLoadGate` is the "loading / session expired / load error" screen, `ModalDialog` the window with a title and a
 * close button.
 */

export type LoadGateOptions = {
  /** Heading of the error screens. */
  title: string;
  loadingMessage: string;
  /** `admin` puts the screen into `<main className="admin-state">`; `plain` returns it as it is (learner pages have their own frame). */
  frame?: 'admin' | 'plain';
  /** Under the "session expired" message: the sign-in link by default, `false` for no link. */
  loginLink?: ReactNode | false;
  /** Under a load error: for example the way back to the learner portal. */
  errorAction?: ReactNode;
};

/** The screen to show instead of the page while its data is not there: `if (state.status !== 'loaded') return renderLoadGate(state, t, {...});`. */
export function renderLoadGate(state: Exclude<AsyncDataState<unknown>, { status: 'loaded' }>, t: TFunction, options: LoadGateOptions): ReactElement {
  const wrap = (node: ReactElement) => (options.frame === 'plain' ? node : <main className="admin-state">{node}</main>);
  if (state.status === 'loading') return wrap(<PageState message={options.loadingMessage} variant="loading" />);
  const signIn = options.loginLink === undefined ? <a href="/login">{t('login.navLink')}</a> : options.loginLink || undefined;
  const action = state.status === 'unauthenticated' ? signIn : options.errorAction;
  return wrap(<PageState title={options.title} message={state.message} variant="error" action={action} />);
}

/** A window with a title and a close button. It is shown while `open` is true and calls `onClose` when it closes (button, Esc or backdrop). */
export function ModalDialog({ open, onClose, title, closeLabel, closeGlyph = '×', children }: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  closeLabel: string;
  closeGlyph?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog ref={ref} className="admin-dialog" onClose={onClose}>
      <header className="admin-dialog__header">
        <h2>{title}</h2>
        <button className="admin-dialog__close" type="button" aria-label={closeLabel} onClick={onClose}>{closeGlyph}</button>
      </header>
      {children}
    </dialog>
  );
}
