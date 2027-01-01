import { useEffect, useId, useRef, type ReactNode } from 'react';
import { LineIcon } from './lineIcons.js';
import { useTranslation } from 'react-i18next';

import { MoreMenu } from './ui.js';
import { WorkplaceChecksOffNotice } from './WorkplaceChecksOff.js';

export { AdminPageLayout, type AdminNavItem } from './shell/AdminShell.js';
export { ShellIcon } from './shell/ShellIcon.js';

// ── ChecklistsTabs ───────────────────────────────────────────────────────────

export type ChecklistsTabKey = 'checklists' | 'sessions' | 'scales' | 'analytics';

const CHECKLISTS_TABS: readonly { key: ChecklistsTabKey; href: string; labelKey: string; fallback: string }[] = [
  { key: 'checklists', href: '/admin/checklists', labelKey: 'admin.checklists.title', fallback: 'Checklists' },
  { key: 'sessions', href: '/admin/checklists/sessions', labelKey: 'admin.checklists.sessions.title', fallback: 'Sessions' },
  { key: 'scales', href: '/admin/checklists/scales', labelKey: 'admin.checklists.scaleManager.title', fallback: 'Evaluation scales' },
  // PR 461: analytics over several sheets; the old employee analytics stay on /admin/checklists/analytics.
  { key: 'analytics', href: '/admin/checklists/sheet-analytics', labelKey: 'sheetAnalytics.tab', fallback: 'Analytics' },
];

/** In-page tab strip shared by the checklist builder and the workplace-training session screens. */
export function ChecklistsTabs({ current }: { current: ChecklistsTabKey }) {
  const { t } = useTranslation();
  return (
    <>
    <nav aria-label={t('admin.checklists.tabsLabel', 'Checklist sections')} className="admin-org-tabs">
      {CHECKLISTS_TABS.map((tab) => (
        <a
          aria-current={tab.key === current ? 'page' : undefined}
          className="admin-org-tabs__tab"
          href={tab.href}
          key={tab.key}
        >
          {t(tab.labelKey, tab.fallback)}
        </a>
      ))}
    </nav>
    {current === 'sessions' && <WorkplaceChecksOffNotice />}
    </>
  );
}

type AdminPageHeaderProps = {
  eyebrow?: string;
  title: ReactNode;
  subtitle?: ReactNode;
  /** Free-form actions of older pages; new pages use `primary` and `more`. */
  action?: ReactNode;
  /** The one main button of the page (visual rule 2). */
  primary?: ReactNode;
  /** Rare actions behind the «⋯» button: `label` is its accessible name, `children` are `role="menuitem"` elements. */
  more?: { label: string; children: ReactNode };
};

export function AdminPageHeader({ eyebrow, title, subtitle, action, primary, more }: AdminPageHeaderProps) {
  return (
    <header className="admin-topbar">
      <div>
        {eyebrow ? <p className="admin-topbar__eyebrow">{eyebrow}</p> : null}
        <h1>{title}</h1>
        {subtitle ? <p>{subtitle}</p> : null}
      </div>
      {action}
      {/* The reference keeps an empty row of actions on pages without any: on a phone it still takes its place under the title. */}
      {primary || more ? <div className="admin-header-actions">{primary}{more ? <MoreMenu label={more.label}>{more.children}</MoreMenu> : null}</div> : action ? null : <div aria-hidden="true" className="admin-header-actions" />}
    </header>
  );
}

type AdminCardProps = {
  children: ReactNode;
};

export function AdminCard({ children }: AdminCardProps) {
  return <article className="admin-card">{children}</article>;
}

type AdminSectionCardProps = {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  /** Search and filters, rendered between the header and the content. */
  toolbar?: ReactNode;
  children: ReactNode;
};

/** Titled card holding one table or list, with its primary action in the header (UI refresh PR 313). */
export function AdminSectionCard({ title, subtitle, action, toolbar, children }: AdminSectionCardProps) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className="admin-section-card">
      <header className="admin-section-card__head">
        <div>
          <h2 id={titleId}>{title}</h2>
          {subtitle ? <p>{subtitle}</p> : null}
        </div>
        {action}
      </header>
      {toolbar ? <div className="admin-section-card__toolbar">{toolbar}</div> : null}
      {children}
    </section>
  );
}

// ── FormField ─────────────────────────────────────────────────────────────────

type FormFieldProps = {
  id: string;
  label: string;
  required?: boolean;
  hint?: string;
  error?: string;
  children: ReactNode;
};

export function FormField({ id, label, required, hint, error, children }: FormFieldProps) {
  return (
    <div className="admin-form__field">
      <label htmlFor={id}>
        {label}{required ? ' *' : ''}
      </label>
      {children}
      {hint && !error ? <span className="admin-form__hint">{hint}</span> : null}
      {error ? (
        <p className="admin-form__field-error" id={`${id}-error`} role="alert">{error}</p>
      ) : null}
    </div>
  );
}

// ── ConfirmDialog ─────────────────────────────────────────────────────────────

type ConfirmDialogProps = {
  open: boolean;
  title: string;
  message: ReactNode;
  onConfirm: () => void;
  onCancel: () => void;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'default';
  /** A third choice between "stay" and "confirm" (e.g. "Don't save"); shown only when both are given. */
  secondaryLabel?: string;
  onSecondary?: () => void;
};

export function ConfirmDialog({
  open,
  title,
  message,
  onConfirm,
  onCancel,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'default',
  secondaryLabel,
  onSecondary,
}: ConfirmDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    if (open) {
      returnFocusRef.current = document.activeElement as HTMLElement | null;
      ref.current?.showModal();
      confirmRef.current?.focus();
    } else if (ref.current?.open) {
      ref.current.close();
    }
  }, [open]);

  function handleClose() {
    if (open) onCancel();
    requestAnimationFrame(() => returnFocusRef.current?.focus());
  }

  return (
    <dialog aria-labelledby={titleId} className="ds-dialog ds-window" ref={ref} onClick={(event) => { if (event.target === event.currentTarget) onCancel(); }} onClose={handleClose}>
      <header className="ds-window__head">
        <h2 id={titleId}>{title}</h2>
        <button aria-label={cancelLabel} className="ds-window__close" onClick={onCancel} type="button"><LineIcon name="x" size={18} /></button>
      </header>
      <div className="ds-window__body">
        <p className="lr-msg">{message}</p>
      </div>
      <footer className="ds-window__foot">
        <button className="ds-button ds-button--secondary ds-button--md" onClick={onCancel} type="button">{cancelLabel}</button>
        {secondaryLabel && onSecondary && (
          <button className="ds-button ds-button--secondary ds-button--md" onClick={onSecondary} type="button">{secondaryLabel}</button>
        )}
        <button className={`ds-button ds-button--md ${variant === 'danger' ? 'ds-button--danger' : 'ds-button--primary'}`} onClick={onConfirm} ref={confirmRef} type="button">{confirmLabel}</button>
      </footer>
    </dialog>
  );
}
