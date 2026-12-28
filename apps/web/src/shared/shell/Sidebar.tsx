import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import type { ShellCounters } from '../api/shellCounters.js';
import { NavIcon, navIconForHref } from '../navIcons.js';
import { SidebarCollapseToggle } from '../sidebarCollapse.js';
import { Avatar } from '../ui.js';
import { ShellIcon } from './ShellIcon.js';
import type { AdminSidebarNavItem, AdminSidebarSection } from './menu.js';

const GIB = 1024 ** 3;

/** The number shown next to an entry: the counter of the request, or nothing. */
function itemCount(item: AdminSidebarNavItem, counters: ShellCounters | null): number {
  if (!item.counter || !counters) return 0;
  return counters[item.counter];
}

/** «0,9» GB with the decimal sign of the language. */
function gigabytes(bytes: number, locale: string): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 1, minimumFractionDigits: 1 }).format(bytes / GIB);
}

function StorageStrip({ counters }: { counters: ShellCounters }) {
  const { t, i18n } = useTranslation();
  const { usedBytes, limitBytes } = counters.storage;
  const used = gigabytes(usedBytes, i18n.language);
  const limit = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 }).format(limitBytes / GIB);
  const percent = Math.min(100, Math.round((usedBytes / limitBytes) * 100));
  return (
    <div aria-label={t('shell.storage.label', { used, limit })} className="shell-storage" role="group">
      <div><span>{t('shell.storage.title')}</span><b>{t('shell.storage.value', { used, limit })}</b></div>
      <div aria-hidden="true" className="shell-storage__bar"><i style={{ width: `${Math.max(percent, usedBytes > 0 ? 2 : 0)}%` }} /></div>
    </div>
  );
}

type SidebarProps = {
  sections: readonly AdminSidebarSection[];
  activeItem: AdminSidebarNavItem | null;
  counters: ShellCounters | null;
  collapsed: boolean;
  isGroupOpen: (section: AdminSidebarSection) => boolean;
  onToggleGroup: (section: AdminSidebarSection) => void;
  onToggleAll: () => void;
  allOpen: boolean;
  onToggleCollapsed: () => void;
  user?: { firstName: string; lastName?: string | null; avatarColor?: number | null } | undefined;
  roleLabel: string;
  profileHref: string;
  /** The brand, the close button and the mobile actions stay with the layout; they are passed in. */
  header: ReactNode;
  mobileActions: ReactNode;
  navLabel: string;
  sidebarRef: React.Ref<HTMLElement>;
  open: boolean;
};

/** The sidebar of the reference: sections that fold, red numbers, a dot on a folded section that has one, the storage strip and the person's card. */
export function Sidebar(props: SidebarProps) {
  const { t, i18n } = useTranslation();
  const { sections, activeItem, counters, collapsed } = props;
  const name = props.user ? [props.user.lastName, props.user.firstName].filter(Boolean).join(' ') : '';
  const counterText = (item: AdminSidebarNavItem, count: number) => (item.counter === 'invitedUsers' ? t('shell.counter.invited', { n: count }) : item.counter === 'overdueAssignments' ? t('shell.counter.overdue', { n: count }) : t('shell.counter.reviews', { n: count }));
  return (
    <aside aria-label={props.navLabel} className={`admin-sidebar${props.open ? ' admin-sidebar--open' : ''}`} ref={props.sidebarRef}>
      {props.header}
      <nav className="admin-nav">
        {sections.length > 2 ? (
          <button className="admin-nav-all" onClick={props.onToggleAll} type="button">
            {props.allOpen ? t('admin.nav.collapseAll', 'Collapse all') : t('admin.nav.expandAll', 'Expand all')}
          </button>
        ) : null}
        {sections.map((section) => {
          const open = props.isGroupOpen(section) || sections.length <= 2;
          const hasCount = section.items.some((item) => itemCount(item, counters) > 0);
          const panelId = `admin-nav-${section.id}`;
          return (
            <div className="admin-nav-section" data-open={open ? 'true' : 'false'} key={section.id}>
              <button aria-controls={panelId} aria-expanded={open} className="admin-nav-section-label" onClick={() => props.onToggleGroup(section)} type="button">
                <span>{section.label}</span>
                {!open && hasCount ? <i aria-label={t('shell.counter.dot')} className="admin-nav-dot" role="img" /> : null}
                <span aria-hidden="true" className="admin-nav-section-label__chevron"><ShellIcon name="chevron" /></span>
              </button>
              <div hidden={!open && !collapsed} id={panelId}>
                {section.items.map((item) => {
                  const count = itemCount(item, counters);
                  return (
                    <a aria-current={item === activeItem ? 'page' : undefined} className="admin-nav-link" href={item.href} key={item.href} title={collapsed ? item.label : undefined}>
                      <NavIcon name={item.icon ?? navIconForHref(item.href)} />
                      <span>{item.label}</span>
                      {count > 0 ? <em aria-label={counterText(item, count)} className={item.tone === 'bad' ? 'admin-nav-count admin-nav-count--bad' : 'admin-nav-count'}>{new Intl.NumberFormat(i18n.language).format(count)}</em> : null}
                    </a>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>
      <div className="admin-sidebar-footer">
        {counters && counters.storage.limitBytes > 0 ? <StorageStrip counters={counters} /> : null}
        <SidebarCollapseToggle collapsed={collapsed} onToggle={props.onToggleCollapsed} />
        {props.user ? (
          <a className="admin-sidebar-user" href={props.profileHref}>
            <Avatar decorative firstName={props.user.firstName} lastName={props.user.lastName ?? undefined} size="sm" tone={props.user.avatarColor} />
            <div className="admin-sidebar-user__info">
              <div className="admin-sidebar-user__name">{name}</div>
              <div className="admin-sidebar-user__email">{props.roleLabel}</div>
            </div>
          </a>
        ) : null}
        {props.mobileActions}
      </div>
    </aside>
  );
}
