import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { getOrgStructureCounts, type OrgStructureCounts } from './api/org-structure-admin.js';
import { MoreMenu } from './ui.js';
import { ORG_STRUCTURE_TABS, type OrgStructureTabKey } from './shell/menu.js';

export { AdminPageLayout, type AdminNavItem } from './shell/AdminShell.js';
export { type OrgStructureTabKey } from './shell/menu.js';
export { ShellIcon } from './shell/ShellIcon.js';

// ── OrgStructureTabs ─────────────────────────────────────────────────────────

/** In-page tab strip shared by the five pages that make up the "Organizational structure" section. */
export function OrgStructureTabs({ current, counts }: { current: OrgStructureTabKey; counts?: OrgStructureCounts }) {
  const { t } = useTranslation();
  const countByTab: Partial<Record<OrgStructureTabKey, number>> | undefined = counts ? {
    departments: counts.departments,
    positions: counts.positions,
    positionCourses: counts.positionCourses,
    groups: counts.groups,
    importHistory: counts.historyEvents,
  } : undefined;
  const stripRef = useRef<HTMLElement>(null);

  // On narrow screens the strip scrolls horizontally; keep the current tab visible.
  useEffect(() => {
    const strip = stripRef.current;
    const active = strip?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!strip || !active) return;
    const offset = active.getBoundingClientRect().left - strip.getBoundingClientRect().left + strip.scrollLeft;
    strip.scrollLeft = offset - (strip.clientWidth - active.offsetWidth) / 2;
  }, [current, counts]);

  return (
    <nav aria-label={t('admin.orgStructure.tabsLabel', 'Organizational structure sections')} className="admin-org-tabs" ref={stripRef}>
      {ORG_STRUCTURE_TABS.map((tab) => (
        <a
          aria-current={tab.key === current ? 'page' : undefined}
          className="admin-org-tabs__tab"
          href={tab.href}
          key={tab.key}
        >
          <span>{t(tab.labelKey, tab.fallback)}</span>
          {countByTab?.[tab.key] !== undefined ? <span className="admin-org-tabs__count">{countByTab[tab.key]}</span> : null}
        </a>
      ))}
    </nav>
  );
}

export type OrgStructureCountsState = { counts: OrgStructureCounts | undefined; reload: () => void };

/** Section counts for the tab pills; `reload` refreshes them after a create/archive/restore. */
export function useOrgStructureCounts(enabled = true): OrgStructureCountsState {
  const [counts, setCounts] = useState<OrgStructureCounts>();
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    void getOrgStructureCounts()
      .then((nextCounts) => { if (active) setCounts(nextCounts); })
      .catch(() => { /* Counts are supplementary; navigation remains available on request failure. */ });
    return () => { active = false; };
  }, [enabled, version]);

  return { counts, reload: () => setVersion((value) => value + 1) };
}

type OrgStructurePageHeaderProps = {
  current: OrgStructureTabKey;
  action?: ReactNode;
  /** Pass when the page also shows or refreshes the counts, so they are fetched once. */
  countsState?: OrgStructureCountsState;
};

/** Shared section identity and navigation for every organizational-structure page. */
export function OrgStructurePageHeader({ current, action, countsState }: OrgStructurePageHeaderProps) {
  const { t } = useTranslation();
  const ownCounts = useOrgStructureCounts(!countsState);
  const { counts } = countsState ?? ownCounts;

  return (
    <div className="admin-org-section-header">
      <AdminPageHeader
        action={action}
        eyebrow={t('admin.orgStructure.eyebrow', 'Settings')}
        title={t('admin.orgStructure.title', 'Organizational structure')}
        subtitle={t('admin.orgStructure.subtitle', 'Manage departments, positions, training requirements, groups, and data imports.')}
      />
      <OrgStructureTabs current={current} counts={counts} />
    </div>
  );
}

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
  message: string;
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
    <dialog aria-labelledby={titleId} className="admin-dialog" ref={ref} onClose={handleClose}>
      <div className="admin-dialog__header">
        <h2 id={titleId}>{title}</h2>
        <button
          aria-label={cancelLabel}
          className="admin-dialog__close"
          onClick={onCancel}
          type="button"
        >
          ✕
        </button>
      </div>
      <div className="admin-form">
        <p style={{ margin: 0, color: 'var(--color-text)' }}>{message}</p>
        <div className="admin-form__actions">
          <button className="admin-btn admin-btn--secondary" onClick={onCancel} type="button">
            {cancelLabel}
          </button>
          {secondaryLabel && onSecondary && (
            <button className="admin-btn admin-btn--secondary" onClick={onSecondary} type="button">
              {secondaryLabel}
            </button>
          )}
          <button
            className={`admin-btn ${variant === 'danger' ? 'admin-btn--danger' : 'admin-btn--primary'}`}
            onClick={onConfirm}
            ref={confirmRef}
            type="button"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
