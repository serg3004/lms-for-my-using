import {
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentPropsWithRef,
  type CSSProperties,
  type HTMLAttributes,
  type InputHTMLAttributes,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type RefObject,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';

type SkipLinkProps = { label: string; targetId?: string };

export function SkipLink({ label, targetId = 'main-content' }: SkipLinkProps) {
  function focusTarget() {
    const target = document.getElementById(targetId);
    if (!target) return;

    target.focus();
    target.scrollIntoView();
  }

  return (
    <a
      className="ui-skip-link"
      href={`#${targetId}`}
      onClick={(event) => {
        event.preventDefault();
        focusTarget();
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Enter') return;

        event.preventDefault();
        focusTarget();
      }}
    >
      {label}
    </a>
  );
}

type PageSkeletonProps = {
  title?: string;
  message?: string;
  rows?: number;
  action?: ReactNode;
};

export function PageSkeleton({ title, message, rows = 3, action }: PageSkeletonProps) {
  return (
    <section className="ui-state ui-state--loading" role="status" aria-busy="true">
      {title ? <h1>{title}</h1> : null}
      {message ? <p>{message}</p> : null}
      <div className="ui-skeleton-list" aria-hidden="true">
        {Array.from({ length: rows }, (_, index) => (
          <div className="ui-skeleton-card" key={index}>
            <span className="ui-skeleton-line ui-skeleton-line--wide" />
            <span className="ui-skeleton-line" />
            <span className="ui-skeleton-line ui-skeleton-line--short" />
          </div>
        ))}
      </div>
      {action ? <div className="ui-state__action">{action}</div> : null}
    </section>
  );
}

type PageStateVariant = 'loading' | 'info' | 'error';

type PageStateProps = {
  title?: string;
  message: string;
  action?: ReactNode;
  variant?: PageStateVariant;
};

export function PageState({ title, message, action, variant = 'info' }: PageStateProps) {
  if (variant === 'loading') {
    return <PageSkeleton title={title} message={message} action={action} />;
  }

  return (
    <section className={`ui-state ui-state--${variant}`} role={variant === 'error' ? 'alert' : 'status'}>
      {title ? <h1>{title}</h1> : null}
      <p>{message}</p>
      {action ? <div className="ui-state__action">{action}</div> : null}
    </section>
  );
}

type EmptyStateProps = {
  title?: string;
  message: string;
  action?: ReactNode;
};

export function EmptyState({ title, message, action }: EmptyStateProps) {
  return (
    <section className="ui-state ui-state--empty" role="status">
      {title ? <h1>{title}</h1> : null}
      <p>{message}</p>
      {action ? <div className="ui-state__action">{action}</div> : null}
    </section>
  );
}

/* ─────────────────────────────────────────────────────────────────────────
   Design system components (PR 142) — ds-* prefix
   ───────────────────────────────────────────────────────────────────────── */

// ── Button ──────────────────────────────────────────────────────────────────

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'text' | 'danger';
type ButtonSize = 'sm' | 'md';

type ButtonProps = ComponentPropsWithRef<'button'> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
};

export function Button({ variant = 'primary', size = 'md', className, children, ...rest }: ButtonProps) {
  const cls = ['ds-button', `ds-button--${variant}`, `ds-button--${size}`, className].filter(Boolean).join(' ');
  return (
    <button className={cls} {...rest}>
      {children}
    </button>
  );
}

// ── Badge ────────────────────────────────────────────────────────────────────

// `success`/`info`/`danger` are generic tone variants (PR 294 UI foundation) -- the same tokens
// as `done`/`new`/`overdue` above, but named by tone rather than by checklist-template semantics
// so other status families (e.g. ChecklistInstance/ChecklistSession lifecycle status, see
// apps/web/src/shared/checklistStatus.ts) can reuse them without borrowing a template-specific name.
export type BadgeVariant = 'neutral' | 'accent' | 'published' | 'draft' | 'overdue' | 'done' | 'new' | 'warning' | 'success' | 'info' | 'danger';

type BadgeProps = {
  variant?: BadgeVariant;
  children: ReactNode;
  style?: CSSProperties;
};

export function Badge({ variant = 'neutral', children, style }: BadgeProps) {
  return <span className={`ds-badge ds-badge--${variant}`} style={style}>{children}</span>;
}

// ── Card ─────────────────────────────────────────────────────────────────────

type CardProps = {
  children: ReactNode;
  compact?: boolean;
  flat?: boolean;
  className?: string;
  style?: CSSProperties;
};

export function Card({ children, compact, flat, className, style }: CardProps) {
  const cls = [
    'ds-card',
    compact ? 'ds-card--compact' : null,
    flat ? 'ds-card--flat' : null,
    className,
  ]
    .filter(Boolean)
    .join(' ');
  return <div className={cls} style={style}>{children}</div>;
}

// ── Input ────────────────────────────────────────────────────────────────────

type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  label?: string;
  hint?: string;
  error?: string;
};

export function Input({ label, hint, error, id, className, ...rest }: InputProps) {
  const inputCls = ['ds-input', error ? 'ds-input--error' : null, className].filter(Boolean).join(' ');
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const descriptionId = hint || error ? `${inputId}-description` : undefined;
  return (
    <div className="ds-field">
      {label ? (
        <label className="ds-field__label" htmlFor={inputId}>
          {label}
        </label>
      ) : null}
      <input aria-describedby={descriptionId} aria-invalid={error ? true : undefined} id={inputId} className={inputCls} {...rest} />
      {hint && !error ? <span className="ds-field__hint" id={descriptionId}>{hint}</span> : null}
      {error ? <span className="ds-field__error" id={descriptionId} role="alert">{error}</span> : null}
    </div>
  );
}

type FieldProps = { label?: string; hint?: string; error?: string };

export function Select({ label, hint, error, id, className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & FieldProps) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const descriptionId = hint || error ? `${fieldId}-description` : undefined;
  return <div className="ds-field">
    {label ? <label className="ds-field__label" htmlFor={fieldId}>{label}</label> : null}
    <select {...rest} aria-describedby={descriptionId} aria-invalid={error ? true : undefined} className={['ds-input', error ? 'ds-input--error' : null, className].filter(Boolean).join(' ')} id={fieldId}>{children}</select>
    {hint && !error ? <span className="ds-field__hint" id={descriptionId}>{hint}</span> : null}
    {error ? <span className="ds-field__error" id={descriptionId} role="alert">{error}</span> : null}
  </div>;
}

export function Textarea({ label, hint, error, id, className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & FieldProps) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const descriptionId = hint || error ? `${fieldId}-description` : undefined;
  return <div className="ds-field">
    {label ? <label className="ds-field__label" htmlFor={fieldId}>{label}</label> : null}
    <textarea {...rest} aria-describedby={descriptionId} aria-invalid={error ? true : undefined} className={['ds-input', 'ds-textarea', error ? 'ds-input--error' : null, className].filter(Boolean).join(' ')} id={fieldId} />
    {hint && !error ? <span className="ds-field__hint" id={descriptionId}>{hint}</span> : null}
    {error ? <span className="ds-field__error" id={descriptionId} role="alert">{error}</span> : null}
  </div>;
}

// ── SearchInput ──────────────────────────────────────────────────────────────

type SearchInputProps = {
  value: string;
  onChange: (value: string) => void;
  /** Accessible name. Falls back to the visible placeholder for compatibility. */
  label?: string;
  placeholder?: string;
  className?: string;
};

export function SearchInput({ value, onChange, label, placeholder, className }: SearchInputProps) {
  return (
    <div className={['ds-search', className].filter(Boolean).join(' ')}>
      <span aria-hidden="true" className="ds-search__icon">
        <svg fill="none" height="18" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24" width="18"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
      </span>
      <input
        aria-label={label ?? placeholder ?? 'Search'}
        className="ds-search__input"
        placeholder={placeholder}
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

// ── ProgressBar ──────────────────────────────────────────────────────────────

type ProgressBarSize = 'sm' | 'md' | 'lg';

type ProgressBarProps = {
  value: number;
  max?: number;
  size?: ProgressBarSize;
  label?: string;
};

export function ProgressBar({ value, max = 100, size = 'md', label }: ProgressBarProps) {
  const pct = Math.round(Math.min(100, Math.max(0, (value / max) * 100)));
  const cls = ['ds-progress', size !== 'md' ? `ds-progress--${size}` : null].filter(Boolean).join(' ');
  return (
    <div
      aria-label={label}
      aria-valuemax={max}
      aria-valuemin={0}
      aria-valuenow={value}
      className={cls}
      role="progressbar"
    >
      <div className="ds-progress__fill" style={{ width: `${pct}%` }} />
    </div>
  );
}

// ── Avatar ───────────────────────────────────────────────────────────────────

type AvatarSize = 'sm' | 'md' | 'lg';

type AvatarProps = {
  firstName: string;
  lastName?: string;
  size?: AvatarSize;
};

const AVATAR_PALETTE = ['#2563eb', '#047857', '#7c3aed', '#c2410c', '#be185d'];

function avatarColor(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (name.charCodeAt(i) + ((h << 5) - h)) | 0;
  return AVATAR_PALETTE[Math.abs(h) % AVATAR_PALETTE.length];
}

/** Stage 28.10: the eight gradients of the reference, chosen by the person in the profile. */
export const AVATAR_GRADIENTS = ['#4f46e5,#7c3aed', '#0369a1,#06b6d4', '#067647,#34d399', '#d97706,#f59e0b', '#be185d,#f472b6', '#6d28d9,#a78bfa', '#0f766e,#2dd4bf', '#b91c1c,#fb7185'].map((pair) => `linear-gradient(135deg,${pair})`);

export function Avatar({ firstName, lastName, size = 'md', decorative = false, tone }: AvatarProps & { decorative?: boolean; tone?: number | null }) {
  const background = AVATAR_GRADIENTS[tone ?? -1] ?? avatarColor(`${firstName}${lastName ?? ''}`);
  const initials = `${firstName[0] ?? ''}${lastName?.[0] ?? ''}`.toUpperCase();
  if (decorative) {
    // The initials are drawn by CSS, so they are not part of the visible text of a button that holds the avatar.
    return <span aria-hidden="true" className={`ds-avatar ds-avatar--${size} ds-avatar--drawn`} data-initials={initials} style={{ background }} />;
  }
  return (
    <span
      aria-label={[firstName, lastName].filter(Boolean).join(' ')}
      className={`ds-avatar ds-avatar--${size}`}
      style={{ background }}
    >
      {initials}
    </span>
  );
}

// ── StatCard ─────────────────────────────────────────────────────────────────

type StatCardProps = {
  label: string;
  value: string | number;
  trend?: ReactNode;
  valueStyle?: CSSProperties;
};

export function StatCard({ label, value, trend, valueStyle }: StatCardProps) {
  return (
    <div className="stat-card">
      <div className="stat-card__value" style={valueStyle}>{value}</div>
      <div className="stat-card__label">{label}</div>
      {trend ? <div className="stat-card__trend">{trend}</div> : null}
    </div>
  );
}

// ── StatsGrid ────────────────────────────────────────────────────────────────

type StatsGridProps = {
  children: ReactNode;
};

export function StatsGrid({ children }: StatsGridProps) {
  return <div className="stats-grid">{children}</div>;
}

// ── SectionHeader ─────────────────────────────────────────────────────────────

type SectionHeaderProps = {
  title: string;
  actions?: ReactNode;
};

export function SectionHeader({ title, actions }: SectionHeaderProps) {
  return (
    <div className="section-header">
      <h2>{title}</h2>
      {actions ? <div className="section-header__right">{actions}</div> : null}
    </div>
  );
}

// ── TableWrap ─────────────────────────────────────────────────────────────────

type TableWrapProps = {
  children: ReactNode;
};

export function TableWrap({ children }: TableWrapProps) {
  return <div className="admin-table-wrap">{children}</div>;
}

// ── Spinner ──────────────────────────────────────────────────────────────────

type SpinnerSize = 'sm' | 'md' | 'lg';

type SpinnerProps = {
  size?: SpinnerSize;
  label?: string;
};

export function Spinner({ size = 'md', label = 'Loading…' }: SpinnerProps) {
  return <span aria-label={label} className={`ds-spinner ds-spinner--${size}`} role="status" />;
}

// ── DataTable ────────────────────────────────────────────────────────────────

export type Column<T> = {
  key: string;
  label: string;
  render: (row: T) => ReactNode;
  sortable?: boolean;
  priority: 'primary' | 'secondary' | 'tertiary';
  /** `end` right-aligns numeric columns (counts, days) with tabular figures. */
  align?: 'end';
};

export type DataTableSort = {
  key: string;
  direction: 'ascending' | 'descending';
};

export type DataTableSelection<T> = {
  selectedKeys: ReadonlySet<string>;
  onChange: (selectedKeys: Set<string>) => void;
  isRowSelectable?: (row: T) => boolean;
  selectAllLabel?: string;
  rowLabel?: (row: T) => string;
  /** Text of the batch-actions bar, e.g. "Selected: 3"; defaults to English. */
  selectedLabel?: (count: number) => string;
};

export type DataTableExpansion<T> = {
  expandedKeys: ReadonlySet<string>;
  onChange: (expandedKeys: Set<string>) => void;
  render: (row: T) => ReactNode;
  expandLabel?: (row: T) => string;
  collapseLabel?: (row: T) => string;
};

export type DataTableResponsiveDetails<T> = {
  /** Accessible name for the column containing the mobile details toggle. */
  label: string;
  expandLabel: (row: T) => string;
  collapseLabel: (row: T) => string;
};

export type DataTableProps<T> = {
  label: string;
  columns: Column<T>[];
  rows: T[];
  keyExtractor: (row: T) => string;
  emptyMessage?: string;
  loading?: boolean;
  loadingMessage?: string;
  density?: 'default' | 'compact' | 'dense';
  sort?: DataTableSort;
  onSortChange?: (sort: DataTableSort) => void;
  selection?: DataTableSelection<T>;
  batchActions?: ReactNode | ((selectedRows: T[]) => ReactNode);
  expansion?: DataTableExpansion<T>;
  /**
   * Pointer shortcut for the whole row. Clicks that start on a link, button or form control are
   * ignored, and the row itself is not focusable: callers must keep a keyboard-reachable control
   * (e.g. a link in the primary cell) that does the same thing.
   */
  onRowClick?: (row: T) => void;
  /** Stage 28.3: a row that shows one cell over the whole width (a folder row of the tasks list); it has no checkbox. */
  fullRow?: (row: T) => ReactNode | undefined;
  /** PR 411: extra attributes and handlers of a row (focus, context menu, keys); they never replace the table's own. */
  rowProps?: (row: T) => HTMLAttributes<HTMLTableRowElement> & { [attribute: `data-${string}`]: string | undefined };
  /**
   * Makes secondary and tertiary columns available in an expandable details
   * region when responsive CSS removes them from the table row.
   */
  responsiveDetails: DataTableResponsiveDetails<T>;
};

type ExpandedRowProps<T> = {
  row: T; columnSpan: number; expansion?: { render: (row: T) => ReactNode };
  /** The columns shown as details on a narrow screen; null when there are none. */
  responsiveColumns: Array<{ key: string; label: string; render: (row: T) => ReactNode }> | null;
};

/** The row under a table row: what the page puts there and, on a narrow screen, the columns that did not fit. */
function ExpandedRow<T>({ row, columnSpan, expansion, responsiveColumns }: ExpandedRowProps<T>) {
  return (
    <tr className={`ds-data-table__expanded${expansion ? '' : ' ds-data-table__expanded--responsive'}`}>
      <td colSpan={columnSpan}>
        {expansion?.render(row)}
        {responsiveColumns ? (
          <dl className="ds-data-table__responsive-details">
            {responsiveColumns.map((column) => (
              <div key={column.key}>
                <dt>{column.label}</dt>
                <dd>{column.render(row)}</dd>
              </div>
            ))}
          </dl>
        ) : null}
      </td>
    </tr>
  );
}

export function DataTable<T>({
  label,
  columns,
  rows,
  keyExtractor,
  emptyMessage = 'No items.',
  loading = false,
  loadingMessage = 'Loading…',
  density = 'default',
  sort,
  onSortChange,
  selection,
  batchActions,
  expansion,
  onRowClick,
  rowProps,
  fullRow,
  responsiveDetails,
}: DataTableProps<T>) {
  const [responsiveExpandedKeys, setResponsiveExpandedKeys] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (typeof window === 'undefined' || expansion) return undefined;
    const mobileTable = window.matchMedia('(max-width: 860px)');
    const collapseResponsiveRows = (event: MediaQueryListEvent) => {
      if (!event.matches) setResponsiveExpandedKeys(new Set());
    };
    mobileTable.addEventListener('change', collapseResponsiveRows);
    return () => mobileTable.removeEventListener('change', collapseResponsiveRows);
  }, [expansion]);

  if (loading) {
    return <PageState message={loadingMessage} variant="loading" />;
  }

  if (rows.length === 0) {
    return <EmptyState message={emptyMessage} />;
  }

  const selectableRows = selection ? rows.filter((row) => selection.isRowSelectable?.(row) !== false) : [];
  const selectedRows = selection ? rows.filter((row) => selection.selectedKeys.has(keyExtractor(row))) : [];
  const allSelected = selectableRows.length > 0 && selectableRows.every((row) => selection?.selectedKeys.has(keyExtractor(row)));
  const responsiveColumns = columns.filter((column) => column.priority === 'secondary' || column.priority === 'tertiary');
  // Priority is part of every column's contract, so hidden mobile content must
  // always remain reachable even when a caller does not need custom labels.
  const hasResponsiveDetails = responsiveColumns.length > 0;
  const hasExpansion = Boolean(expansion || hasResponsiveDetails);
  const expansionControlClass = `ds-data-table__control${expansion ? '' : ' ds-data-table__details-control'}`;
  const columnSpan = columns.length + (selection ? 1 : 0) + (hasExpansion ? 1 : 0);

  function updateSelection(key: string, selected: boolean) {
    if (!selection) return;
    const next = new Set(selection.selectedKeys);
    if (selected) next.add(key);
    else next.delete(key);
    selection.onChange(next);
  }

  function updateExpansion(key: string, expanded: boolean) {
    const next = new Set(expansion?.expandedKeys ?? responsiveExpandedKeys);
    if (expanded) next.add(key);
    else next.delete(key);
    if (expansion) expansion.onChange(next);
    else setResponsiveExpandedKeys(next);
  }

  return (
    <div className={`ds-data-table ds-data-table--${density}`}>
      {selection && batchActions && selectedRows.length > 0 ? (
        <div className="ds-data-table__batch-actions" role="region" aria-label={selection.selectedLabel?.(selectedRows.length) ?? `${selectedRows.length} selected`}>
          <span aria-live="polite">{selection.selectedLabel?.(selectedRows.length) ?? `${selectedRows.length} selected`}</span>
          {typeof batchActions === 'function' ? batchActions(selectedRows) : batchActions}
        </div>
      ) : null}
      <TableWrap>
        <table aria-label={label}>
          <thead>
            <tr>
              {selection ? (
                <th className="ds-data-table__control" scope="col">
                  <input
                    aria-label={selection.selectAllLabel ?? 'Select all rows'}
                    checked={allSelected}
                    onChange={(event) => {
                      const next = new Set(selection.selectedKeys);
                      selectableRows.forEach((row) => {
                        const key = keyExtractor(row);
                        if (event.currentTarget.checked) next.add(key);
                        else next.delete(key);
                      });
                      selection.onChange(next);
                    }}
                    type="checkbox"
                  />
                </th>
              ) : null}
              {hasExpansion ? (
                <th className={expansionControlClass} scope="col">
                  <span className="ui-visually-hidden">{responsiveDetails?.label ?? 'Details'}</span>
                </th>
              ) : null}
              {columns.map((col) => (
                <th aria-sort={col.sortable && sort?.key === col.key ? sort.direction : undefined} data-align={col.align} data-priority={col.priority} key={col.key} scope="col">
                  {col.sortable ? (
                    <button
                      className="ds-data-table__sort"
                      onClick={() => onSortChange?.({
                        key: col.key,
                        direction: sort?.key === col.key && sort.direction === 'ascending' ? 'descending' : 'ascending',
                      })}
                      type="button"
                    >
                      {col.label}
                      <span aria-hidden="true" className="ds-data-table__sort-icon">
                        {sort?.key === col.key ? (sort.direction === 'ascending' ? '↑' : '↓') : '↕'}
                      </span>
                    </button>
                  ) : col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const key = keyExtractor(row);
              const selectable = selection?.isRowSelectable?.(row) !== false;
              const expanded = expansion?.expandedKeys.has(key) ?? responsiveExpandedKeys.has(key);
              const whole = fullRow?.(row);
              if (whole !== undefined) {
                return [<tr {...rowProps?.(row)} className="ds-data-table__full" key={key}><td colSpan={columnSpan}>{whole}</td></tr>];
              }
              return [
                <tr
                  {...rowProps?.(row)}
                  key={key}
                  style={onRowClick ? { cursor: 'pointer' } : undefined}
                  onClick={onRowClick ? (event) => {
                    if ((event.target as HTMLElement).closest('a, button, input, select, textarea, label, [role^="menuitem"]')) return;
                    onRowClick(row);
                  } : undefined}
                >
                  {selection ? (
                    <td className="ds-data-table__control">
                      <input
                        aria-label={selection.rowLabel?.(row) ?? `Select row ${key}`}
                        checked={selection.selectedKeys.has(key)}
                        disabled={!selectable}
                        onChange={(event) => updateSelection(key, event.currentTarget.checked)}
                        type="checkbox"
                      />
                    </td>
                  ) : null}
                  {hasExpansion ? (
                    <td className={expansionControlClass}>
                      <button
                        aria-expanded={expanded}
                        aria-label={expanded
                          ? expansion?.collapseLabel?.(row) ?? responsiveDetails?.collapseLabel?.(row) ?? `Collapse row ${key}`
                          : expansion?.expandLabel?.(row) ?? responsiveDetails?.expandLabel?.(row) ?? `Expand row ${key}`}
                        className="ds-data-table__expand"
                        onClick={() => updateExpansion(key, !expanded)}
                        type="button"
                      >
                        {expanded ? '−' : '+'}
                      </button>
                    </td>
                  ) : null}
                  {columns.map((col) => <td data-align={col.align} data-priority={col.priority} key={col.key}>{col.render(row)}</td>)}
                </tr>,
                expanded ? <ExpandedRow columnSpan={columnSpan} expansion={expansion} key={`${key}-expanded`} responsiveColumns={hasResponsiveDetails ? responsiveColumns : null} row={row} /> : null,
              ];
            })}
          </tbody>
        </table>
      </TableWrap>
    </div>
  );
}

// ── Toolbar ───────────────────────────────────────────────────────────────────

type ToolbarProps = {
  left?: ReactNode;
  right?: ReactNode;
  className?: string;
};

export function Toolbar({ left, right, className }: ToolbarProps) {
  return (
    <div className={['admin-toolbar', className].filter(Boolean).join(' ')}>
      {left ? <div className="admin-toolbar__left">{left}</div> : null}
      {right ? <div className="admin-toolbar__right">{right}</div> : null}
    </div>
  );
}

// ── Feedback and interactive primitives ─────────────────────────────────────

export type FeedbackTone = 'info' | 'success' | 'warning' | 'error';

type FeedbackProps = { children: ReactNode; title?: string; tone?: FeedbackTone; action?: ReactNode; className?: string };

export function InlineFeedback({ children, title, tone = 'info', action, className }: FeedbackProps) {
  return <div className={['ds-feedback', `ds-feedback--${tone}`, className].filter(Boolean).join(' ')} role={tone === 'error' ? 'alert' : 'status'}>
    <div>{title ? <strong className="ds-feedback__title">{title}</strong> : null}<div className="ds-feedback__message">{children}</div></div>
    {action ? <div className="ds-feedback__action">{action}</div> : null}
  </div>;
}

export function Toast(props: FeedbackProps) {
  return <aside aria-atomic="true" aria-live={props.tone === 'error' ? 'assertive' : 'polite'} className="ds-toast"><InlineFeedback {...props} /></aside>;
}

// ── Dialog (shared native-<dialog> shell) ─────────────────────────────────────
//
// Low-level modal mechanics -- native <dialog>.showModal() (built-in top-layer + focus trap),
// Escape-to-close, backdrop-click-to-close, and return-focus-to-trigger-on-close -- factored out
// so every modal in the app (ConfirmDialog below, and PR 295's multi-step WizardDialog) shares one
// implementation instead of three (per docs/architecture/adr/ADR_CHECKLIST_SESSION_OVERLAY.md's
// "UI foundation" section). Purely structural: callers own their own header/body/footer markup.
type DialogProps = {
  open: boolean;
  /** Called on Escape or a backdrop click. Callers typically use this to flip `open` to false --
   *  the dialog closes itself once `open` becomes false, this is a notification, not a command. */
  onClose: () => void;
  labelledBy: string;
  describedBy?: string;
  className?: string;
  /** Focused once the dialog opens; defaults to the browser's native default (the dialog itself). */
  initialFocusRef?: RefObject<HTMLElement | null>;
  /** Size and spacing of the dialog box itself (never `display`: a closed dialog stays hidden). */
  style?: CSSProperties;
  children: ReactNode;
};

export function Dialog({ open, onClose, labelledBy, describedBy, className, initialFocusRef, style, children }: DialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      returnFocusRef.current = document.activeElement as HTMLElement | null;
      dialog.showModal();
      initialFocusRef?.current?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
      requestAnimationFrame(() => returnFocusRef.current?.focus());
    }
  }, [open, initialFocusRef]);

  return <dialog aria-describedby={describedBy} aria-labelledby={labelledBy} className={['ds-dialog', className].filter(Boolean).join(' ')} ref={dialogRef} style={style}
    onCancel={(event) => { event.preventDefault(); onClose(); }} onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    {children}
  </dialog>;
}

export { ConfirmDialog } from './ConfirmDialog.js';

// ── WizardDialog (multi-step modal shell, PR 295) ──────────────────────────────
//
// Builds on Dialog above for a numbered-step flow (participants/checklist/schedule/confirmation
// for the session-creation wizard) -- a visual step tracker, per-step content, and a Back/Next
// (or Cancel/Next on the first step) footer. Step validation/content is entirely the caller's;
// this only owns the shell, navigation buttons, and the "can't go past an invalid step" gate.
export type WizardStep = { key: string; label: string };

type WizardDialogProps = {
  open: boolean;
  title: string;
  steps: readonly WizardStep[];
  currentStep: number;
  onClose: () => void;
  onBack: () => void;
  /** Called when Next/submit is pressed. Returning `false` keeps the wizard on the current step
   *  (e.g. the step's own fields failed validation) -- the caller is expected to have already
   *  surfaced why (an InlineFeedback in `children` is the established pattern). */
  onNext: () => boolean | void;
  nextLabel?: string;
  backLabel?: string;
  cancelLabel?: string;
  busy?: boolean;
  /** Disables the Next/submit button so an invalid step visibly blocks progress instead of
   *  silently no-op'ing when onNext returns false. */
  nextDisabled?: boolean;
  children: ReactNode;
};

export function WizardDialog({ open, title, steps, currentStep, onClose, onBack, onNext, nextLabel = 'Next', backLabel = 'Back', cancelLabel = 'Cancel', busy, nextDisabled, children }: WizardDialogProps) {
  const titleId = useId();
  const bodyId = useId();
  const firstFieldRef = useRef<HTMLDivElement>(null);
  const isFirstStep = currentStep === 0;

  return <Dialog className="ds-wizard-dialog" describedBy={bodyId} initialFocusRef={firstFieldRef} labelledBy={titleId} onClose={onClose} open={open}>
    <h2 id={titleId}>{title}</h2>
    <ol className="ds-wizard-dialog__steps">
      {steps.map((step, index) => (
        <li aria-current={index === currentStep ? 'step' : undefined} className={['ds-wizard-dialog__step', index === currentStep ? 'ds-wizard-dialog__step--active' : '', index < currentStep ? 'ds-wizard-dialog__step--done' : ''].filter(Boolean).join(' ')} key={step.key}>
          {index + 1}. {step.label}
        </li>
      ))}
    </ol>
    <div id={bodyId} ref={firstFieldRef} tabIndex={-1}>{children}</div>
    <div className="ds-dialog__actions">
      <button className="ds-button ds-button--secondary ds-button--md" disabled={busy} onClick={isFirstStep ? onClose : onBack} type="button">
        {isFirstStep ? cancelLabel : backLabel}
      </button>
      <Button aria-busy={busy || undefined} disabled={busy || nextDisabled} onClick={onNext} variant="primary">
        {nextLabel}
      </Button>
    </div>
  </Dialog>;
}

type MenuProps = { label: ReactNode; children: ReactNode; align?: 'start' | 'end'; className?: string; buttonClassName?: string; ariaLabel?: string };

export function Menu({ label, children, align = 'start', className, buttonClassName, ariaLabel }: MenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  // PR 393: the panel is placed with `position: fixed` from the trigger's rectangle, so a table wrapper with
  // `overflow-x: auto` (which clips vertically too) can no longer cut off the menu of a bottom row.
  const [placement, setPlacement] = useState<CSSProperties | undefined>(undefined);

  useEffect(() => {
    if (!open) { setPlacement(undefined); return; }
    const root = rootRef.current;
    const button = buttonRef.current;
    function place() {
      if (!button) return;
      const rect = button.getBoundingClientRect();
      const panelHeight = root?.querySelector<HTMLElement>('.ds-menu__content')?.offsetHeight ?? 0;
      const below = window.innerHeight - rect.bottom - 6;
      const above = rect.top - 6;
      const opensUp = panelHeight > 0 && panelHeight > below && above > below;
      // A tall menu that fits on neither side scrolls inside the free space instead of running off the screen.
      const room = Math.max(120, (opensUp ? above : below) - 8);
      setPlacement({
        position: 'fixed',
        ...(panelHeight > room ? { maxHeight: room, overflowY: 'auto' as const } : {}),
        ...(opensUp ? { bottom: window.innerHeight - rect.top + 6, top: 'auto' } : { top: rect.bottom + 6 }),
        ...(align === 'end' ? { right: document.documentElement.clientWidth - rect.right, left: 'auto' } : { left: rect.left }),
      });
    }
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    const items = () => Array.from(root?.querySelectorAll<HTMLElement>('[role^="menuitem"]:not([aria-disabled="true"]):not(:disabled)') ?? []);
    items()[0]?.focus();
    function close(returnFocus = true) { setOpen(false); if (returnFocus) requestAnimationFrame(() => buttonRef.current?.focus()); }
    function pointerDown(event: PointerEvent) { if (root && !root.contains(event.target as Node)) close(false); }
    function keyDown(event: KeyboardEvent) {
      const menuItems = items();
      const index = menuItems.indexOf(document.activeElement as HTMLElement);
      if (event.key === 'Escape') { event.preventDefault(); close(); }
      else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const offset = event.key === 'ArrowDown' ? 1 : -1;
        menuItems[(index + offset + menuItems.length) % menuItems.length]?.focus();
      } else if (event.key === 'Home') { event.preventDefault(); menuItems[0]?.focus(); }
      else if (event.key === 'End') { event.preventDefault(); menuItems.at(-1)?.focus(); }
      else if (event.key === 'Tab') close(false);
    }
    document.addEventListener('pointerdown', pointerDown);
    document.addEventListener('keydown', keyDown);
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true); document.removeEventListener('pointerdown', pointerDown); document.removeEventListener('keydown', keyDown); };
  }, [open, align]);

  return <div className={['ds-menu', className].filter(Boolean).join(' ')} ref={rootRef}>
    <button aria-controls={menuId} aria-expanded={open} aria-label={ariaLabel} aria-haspopup="menu" className={buttonClassName ?? 'ds-button ds-button--secondary ds-button--md'} onClick={() => setOpen((value) => !value)} ref={buttonRef} type="button">{label}</button>
    {open ? <div className={`ds-menu__content ds-menu__content--${align}`} id={menuId} style={placement} onClick={() => { setOpen(false); requestAnimationFrame(() => buttonRef.current?.focus()); }} role="menu">{children}</div> : null}
  </div>;
}

type MoreMenuProps = { label: string; children: ReactNode; align?: 'start' | 'end'; className?: string };

/** The «⋯» menu for rare actions (visual rule 2): one icon button, the caller supplies the accessible name. */
export function MoreMenu({ label, children, align = 'end', className }: MoreMenuProps) {
  return <Menu align={align} ariaLabel={label} buttonClassName="ds-button ds-button--text ds-button--icon" className={className} label={<span aria-hidden="true">⋯</span>}>{children}</Menu>;
}

// ── Tabs ────────────────────────────────────────────────────────────────────

export type TabItem = { key: string; label: ReactNode; disabled?: boolean };

type TabsProps = { label: string; tabs: TabItem[]; value: string; onChange: (key: string) => void; idPrefix?: string; className?: string };

/** A tab strip with the arrow-key, Home and End behaviour of the ARIA tabs pattern; the caller renders the panel (id `${idPrefix}-panel`). */
export function Tabs({ label, tabs, value, onChange, idPrefix = 'tabs', className }: TabsProps) {
  const enabled = tabs.filter((tab) => !tab.disabled);

  function onKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    const index = enabled.findIndex((tab) => tab.key === value);
    let next = -1;
    if (event.key === 'ArrowRight') next = (index + 1) % enabled.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + enabled.length) % enabled.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = enabled.length - 1;
    if (next < 0 || !enabled[next]) return;
    event.preventDefault();
    onChange(enabled[next].key);
    requestAnimationFrame(() => document.getElementById(`${idPrefix}-tab-${enabled[next]!.key}`)?.focus());
  }

  return (
    <div aria-label={label} className={['admin-org-tabs', className].filter(Boolean).join(' ')} onKeyDown={onKeyDown} role="tablist">
      {tabs.map((tab) => (
        <button aria-controls={`${idPrefix}-panel`} aria-selected={tab.key === value} className="admin-org-tabs__tab" disabled={tab.disabled} id={`${idPrefix}-tab-${tab.key}`} key={tab.key} onClick={() => onChange(tab.key)} role="tab" tabIndex={tab.key === value ? 0 : -1} type="button">{tab.label}</button>
      ))}
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────────────────
   Legacy components — unchanged for backward compatibility
   ───────────────────────────────────────────────────────────────────────── */

type StatusBadgeTone = 'neutral' | 'success' | 'danger';

type StatusBadgeProps = {
  children: ReactNode;
  tone?: StatusBadgeTone;
};

export function StatusBadge({ children, tone = 'neutral' }: StatusBadgeProps) {
  return <span className={`ui-status-badge ui-status-badge--${tone}`}>{children}</span>;
}

/* ─────────────────────────────────────────────────────────────────────────
   Pagination
   ───────────────────────────────────────────────────────────────────────── */

type PaginationProps = {
  page: number;
  pageSize: number;
  total: number;
  onPage: (page: number) => void;
  label?: string;
  /** Defaults keep every existing caller's (untranslated) English text unchanged; PR 315 passes
   *  localized text so a ru-RU screen has no English left, without touching other pages. */
  prevLabel?: string;
  nextLabel?: string;
};

export function Pagination({ page, pageSize, total, onPage, label = 'Pagination', prevLabel = '← Prev', nextLabel = 'Next →' }: PaginationProps) {
  const totalPages = Math.ceil(total / pageSize);
  if (totalPages <= 1) return null;
  return (
    <nav aria-label={label} className="ds-pagination">
      <button
        className="ds-button ds-button--secondary ds-button--sm"
        disabled={page <= 1}
        onClick={() => onPage(page - 1)}
        type="button"
      >
        {prevLabel}
      </button>
      <span aria-atomic="true" aria-live="polite" className="ds-pagination__info">{page} / {totalPages}</span>
      <button
        className="ds-button ds-button--secondary ds-button--sm"
        disabled={page >= totalPages}
        onClick={() => onPage(page + 1)}
        type="button"
      >
        {nextLabel}
      </button>
    </nav>
  );
}
