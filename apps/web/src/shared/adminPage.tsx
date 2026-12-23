import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';

import { AccountDialog } from './accountDialog.js';
import { AccountSwitcher } from './accountSwitcher.js';
import { listSpaces, switchSpace, type Space } from './api/accounts.js';
import { getOrgStructureCounts, type OrgStructureCounts } from './api/org-structure-admin.js';
import { getOrganization } from './api/organizations.js';
import { LanguageSwitcher, NotificationBell } from './learnerLayout.js';
import { logout } from './logout.js';
import { NavIcon, navIconForHref } from './navIcons.js';
import { useNavigationDrawer } from './navigationDrawer.js';
import { SidebarCollapseToggle, useSidebarCollapsed } from './sidebarCollapse.js';
import { useOptionalSession } from './session.js';
import { Avatar, Menu, MoreMenu, SkipLink } from './ui.js';
import { AuthorshipNote } from './AuthorshipNote.js';

import { useThemeSettings } from './theme.js';
import { HelperButtons } from '../features/helper/HelperButtons.js';

const BRAND_NAME = 'LearnSpace';

export type AdminNavItem = {
  label: string;
  href: string;
  isCurrent?: boolean;
};

export type AdminSidebarNavItem = {
  label: string;
  href: string;
  /** Active only on exactly this route (the portal home). */
  exact?: boolean;
  /** Extra path prefixes (besides `href` itself) that should mark this sidebar link as active. */
  activePrefixes?: readonly string[];
};

export type AdminSidebarSection = {
  id: string;
  label: string;
  items: readonly AdminSidebarNavItem[];
  defaultOpen?: boolean;
};

/** Routes grouped under the single "Organizational structure" sidebar entry and its in-page tabs. */
export const ORG_STRUCTURE_TAB_ROUTES = [
  '/admin/departments',
  '/admin/positions',
  '/admin/position-courses',
  '/admin/groups',
  '/admin/competencies',
  '/admin/assignment-rules',
  '/admin/org-structure-tools',
] as const;

const NAV_GROUPS_KEY = 'lms.navGroups';

function readGroupChoice(): Record<string, boolean> {
  try {
    const raw = JSON.parse(localStorage.getItem(NAV_GROUPS_KEY) ?? '{}') as unknown;
    return raw && typeof raw === 'object' ? Object.fromEntries(Object.entries(raw).filter(([, v]) => typeof v === 'boolean')) : {};
  } catch {
    return {};
  }
}

function getAdminNav(t: TFunction): readonly AdminSidebarSection[] {
  // PR 27.1: ten-section sidebar of the reference, limited to the pages that exist today.
  return [
    {
      id: 'main',
      label: t('admin.nav.sectionMain', 'Main'),
      items: [
        { label: t('admin.nav.dashboard', 'Dashboard'), href: '/admin' },
        { label: t('admin.nav.bi', 'Unified dashboard'), href: '/admin/bi' },
        { label: t('admin.nav.notifications', 'Notifications'), href: '/admin/notifications' },
      ],
    },
    {
      id: 'learning',
      label: t('admin.nav.sectionLearning', 'Learning'),
      items: [
        { label: t('admin.nav.courses', 'Courses'), href: '/admin/courses' },
        { label: t('admin.nav.lessons', 'Lessons'), href: '/admin/lessons' },
        { label: t('admin.nav.longreads', 'Longreads'), href: '/admin/longreads' },
        { label: t('admin.nav.materials', 'Materials'), href: '/admin/materials' },
        { label: t('admin.nav.materialProjects', 'Learning materials'), href: '/admin/material-projects' },
        { label: t('admin.nav.assessments', 'Assessments'), href: '/admin/assessments' },
        { label: t('admin.nav.checklists', 'Checklists'), href: '/admin/checklists' },
      ],
    },
    {
      id: 'people',
      label: t('admin.nav.sectionPeople', 'People'),
      items: [
        { label: t('admin.nav.users', 'Users'), href: '/admin/users' },
        { label: t('admin.nav.assignments', 'Assignments'), href: '/admin/assignments' },
        { label: t('admin.nav.results', 'Results'), href: '/admin/results' },
        { label: t('admin.nav.reviews', 'Review of works'), href: '/admin/reviews' },
        { label: t('admin.nav.certificates', 'Certificates'), href: '/admin/certificates' },
      ],
    },
    {
      id: 'analytics',
      label: t('admin.nav.sectionAnalytics', 'Analytics'),
      items: [
        { label: t('admin.nav.analytics', 'Analytics'), href: '/admin/analytics' },
        { label: t('admin.nav.reportLibrary', 'Reports'), href: '/admin/reports' },
        { label: t('admin.nav.geoMap', 'Check map'), href: '/admin/geo-map' },
      ],
    },
    {
      id: 'workplaces',
      label: t('admin.nav.sectionWorkplaces', 'Workplaces'),
      items: [{ label: t('admin.nav.workplaces', 'Workplace QR codes'), href: '/admin/workplaces' }],
    },
    {
      id: 'organization',
      label: t('admin.nav.sectionOrganization', 'Organization'),
      items: [
        {
          label: t('admin.nav.orgStructure', 'Organizational structure'),
          href: ORG_STRUCTURE_TAB_ROUTES[0],
          activePrefixes: ORG_STRUCTURE_TAB_ROUTES,
        },
      ],
    },
    {
      id: 'access',
      label: t('admin.nav.sectionAccess', 'Access and security'),
      items: [
        { label: t('admin.nav.roles', 'Roles'), href: '/admin/roles' },
        { label: t('admin.nav.customRoles', 'Roles and permissions'), href: '/admin/custom-roles' },
        { label: t('passwordPolicy.navTitle'), href: '/admin/password-policy' },
        { label: t('admin.nav.auditLog', 'Audit log'), href: '/admin/audit-log' },
        { label: t('security.navTitle'), href: '/admin/security' },
      ],
    },
    {
      id: 'system',
      label: t('admin.nav.sectionSystem', 'System'),
      items: [
        { label: t('admin.nav.themeSettings', 'Theme settings'), href: '/admin/appearance' },
        { label: t('ai.navTitle'), href: '/admin/ai' },
        { label: t('learner.profileTitle'), href: '/profile' },
        { label: t('admin.nav.escalation', 'Notifications and escalations'), href: '/admin/escalation' },
        { label: t('admin.nav.whatsNew', "What's new"), href: '/admin/whats-new' },
      ],
    },
    {
      id: 'account',
      label: t('spaces.nav.section'),
      items: [{ label: t('spaces.nav.title'), href: '/admin/spaces' }],
    },
  ];
}

function matchesPath(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/** Active by route: the item's own route or any route nested under it (the dashboard only exactly). */
function isAdminItemActive(item: AdminSidebarNavItem, pathname: string): boolean {
  if (item.href === '/admin' || item.exact) return pathname === item.href;
  return [item.href, ...(item.activePrefixes ?? [])].some((prefix) => matchesPath(pathname, prefix));
}

export type AdminBreadcrumb = { label: string; href?: string };

/** Third-level crumbs for routes nested under a sidebar entry, labelled from i18n rather than page props. */
function nestedAdminCrumbs(t: TFunction, pathname: string): AdminBreadcrumb[] {
  const orgTab = ORG_STRUCTURE_TABS.find((tab) => matchesPath(pathname, tab.href));
  if (orgTab) return [{ label: t(orgTab.labelKey, orgTab.fallback), href: orgTab.href }];
  if (pathname === '/admin/checklists/sessions') {
    return [{ label: t('admin.checklists.sessions.title', 'Sessions'), href: '/admin/checklists/sessions' }];
  }
  if (pathname.startsWith('/admin/checklists/sessions/')) {
    return [
      { label: t('admin.checklists.sessions.title', 'Sessions'), href: '/admin/checklists/sessions' },
      { label: t('admin.checklists.report.eyebrow', 'Session report') },
    ];
  }
  return [];
}

/**
 * Breadcrumbs derived from the current route: sidebar section / sidebar entry / nested page. Pages
 * whose route is outside the sidebar fall back to their own `navItems`.
 */
export function buildAdminBreadcrumbs(t: TFunction, pathname: string, navItems: readonly AdminNavItem[]): AdminBreadcrumb[] {
  for (const section of getAdminNav(t)) {
    const item = section.items.find((candidate) => isAdminItemActive(candidate, pathname));
    if (!item) continue;
    const crumbs: AdminBreadcrumb[] = [{ label: section.label }, { label: item.label, href: item.href }];
    const nested = nestedAdminCrumbs(t, pathname);
    if (nested.length) return [...crumbs, ...nested];
    if (pathname !== item.href) {
      const page = navItems[navItems.length - 1];
      if (page && page.label !== item.label) crumbs.push({ label: page.label });
    }
    return crumbs;
  }
  return navItems.map((item) => ({ label: item.label, href: item.href }));
}

/** The portal shows the page name: its menu entry, and for a page opened from it (a course, a test) the entry as a link first. */
function buildPortalCrumbs(t: TFunction, sections: readonly AdminSidebarSection[], pathname: string, navItems: readonly AdminNavItem[]): AdminBreadcrumb[] {
  const items = sections.flatMap((section) => section.items).filter((item) => isAdminItemActive(item, pathname));
  const item = items.sort((a, b) => b.href.length - a.href.length)[0];
  if (!item) return navItems.map((entry) => ({ label: entry.label, href: entry.href }));
  if (pathname === item.href) return [{ label: item.label }];
  const page = navItems[navItems.length - 1];
  return [{ label: item.label, href: item.href }, { label: page && page.label !== item.label ? page.label : t('portal.shell.details') }];
}

function fullName(user: { firstName: string; lastName?: string | null }) {
  return [user.firstName, user.lastName].filter(Boolean).join(' ');
}

type AdminPageLayoutProps = {
  brandLabel: string;
  sidebarLabel: string;
  navItems: readonly AdminNavItem[];
  currentUser?: { firstName: string; lastName?: string; email: string; organizationId?: string };
  /** Route used for active state and breadcrumbs; defaults to `window.location.pathname`. */
  currentPath?: string;
  /** The learner portal reuses this shell with its own menu, home, role name and kiosk rules. */
  portal?: PortalShell;
  children: ReactNode;
};

type PortalShell = {
  sections: readonly AdminSidebarSection[];
  homeHref: string;
  roleLabel: string;
  settingsHref: string;
  /** A badge session: no space or role switching, a notice instead, and sign-out returns to the scan. */
  kiosk?: boolean;
  /** Extra navigation under the page (the phone bar). */
  below?: ReactNode;
};


/** Stage 27 shell: small line icons of the reference top bar and sidebar. */
export function ShellIcon({ name }: { name: 'menu' | 'search' | 'globe' | 'gear' | 'chevron' | 'cap' | 'book' | 'star' | 'layers' | 'bot' | 'shield' }) {
  const paths = {
    menu: <path d="M4 7h16M4 12h16M4 17h16" />,
    search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>,
    globe: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.8 3 2.8 15 0 18M12 3c-2.8 3-2.8 15 0 18" /></>,
    gear: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></>,
    chevron: <path d="m9 6 6 6-6 6" />,
    cap: <><path d="m3 9 9-5 9 5-9 5z" /><path d="M7 11.5V16c0 1.4 2.2 3 5 3s5-1.6 5-3v-4.5M21 9v5" /></>,
    book: <><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z" /><path d="M4 19V5M9 7h6" /></>,
    star: <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z" />,
    layers: <><path d="m12 3 9 5-9 5-9-5z" /><path d="m3 13 9 5 9-5M3 17.5l9 5 9-5" /></>,
    bot: <><rect x="4" y="8" width="16" height="11" rx="3" /><path d="M12 4v4M9 13h.01M15 13h.01M9 16.5h6" /></>,
    shield: <><path d="M12 3 4 6v6c0 4.5 3.3 7.6 8 9 4.7-1.4 8-4.5 8-9V6z" /><path d="m9 12 2 2 4-4" /></>,
  } as const;
  return (
    <svg aria-hidden="true" className={`shell-icon shell-icon--${name}`} fill="none" height="20" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24" width="20">
      {paths[name]}
    </svg>
  );
}

/** «Поиск по всему»: finds sidebar pages by name; Enter opens the first match. */
function ShellSearch({ sections }: { sections: readonly AdminSidebarSection[] }) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const listId = useId();
  const needle = query.trim().toLocaleLowerCase();
  const found = needle
    ? sections.flatMap((section) => section.items.map((item) => ({ ...item, group: section.label })))
      .filter((item) => item.label.toLocaleLowerCase().includes(needle)).slice(0, 8)
    : [];
  return (
    <div className="shell-search">
      <ShellIcon name="search" />
      <input
        aria-controls={needle ? listId : undefined}
        aria-label={t('admin.shell.searchLabel')}
        className="shell-search__input"
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') setQuery('');
          if (event.key === 'Enter' && found[0]) window.location.href = found[0].href;
        }}
        type="text"
        value={query}
      />
      {query ? null : <span aria-hidden="true" className="shell-search__hint">{t('admin.shell.search')}</span>}
      {needle ? (
        <ul className="shell-search__list" id={listId}>
          {found.length ? found.map((item) => (
            <li key={item.href}><a href={item.href}><span>{item.label}</span><small>{item.group}</small></a></li>
          )) : <li className="shell-search__empty">{t('admin.shell.searchEmpty')}</li>}
        </ul>
      ) : null}
    </div>
  );
}

/** The space chip of the top bar: dot, name and a drop-down with the current space, the others, «All spaces» and «New space». */
function WorkspaceChip({ organizationId }: { organizationId?: string }) {
  const { t } = useTranslation();
  const [info, setInfo] = useState<{ name: string; color: string | null; owner: boolean; others: Space[] } | null>(null);
  useEffect(() => {
    if (!organizationId) return;
    let alive = true;
    void listSpaces().then((list) => {
      const current = list.spaces.find((space) => space.id === organizationId);
      if (alive && current) setInfo({ name: current.name, color: current.color, owner: list.isOwner, others: list.spaces.filter((space) => space.id !== organizationId && !space.archived) });
    }).catch(() => getOrganization(organizationId).then((org) => { if (alive) setInfo({ name: org.name, color: null, owner: false, others: [] }); }).catch(() => { /* the product name stays */ }));
    return () => { alive = false; };
  }, [organizationId]);
  const dot = <span aria-hidden="true" className="shell-workspace__dot" style={info?.color ? { background: info.color } : undefined} />;
  const name = <span className="shell-workspace__name">{info?.name ?? BRAND_NAME}</span>;
  async function enter(space: Space) {
    try {
      await switchSpace(space.id);
      window.location.assign('/admin');
    } catch { /* the menu stays; the Spaces page explains the failure */ }
  }
  return (
    <Menu align="start" ariaLabel={t('spaces.chip.label', { name: info?.name ?? BRAND_NAME })} buttonClassName="shell-workspace" className="shell-workspace-menu" label={<>{dot}{name}<ShellIcon name="chevron" /></>}>
      <button aria-current="true" className="shell-workspace-menu__current" role="menuitem" type="button">{dot}<span>{info?.name ?? BRAND_NAME}</span><span aria-hidden="true">✓</span></button>
      {info?.others.map((space) => <button key={space.id} onClick={() => { void enter(space); }} role="menuitem" type="button"><span aria-hidden="true" className="shell-workspace__dot" style={{ background: space.color }} /><span>{space.name}</span></button>)}
      <a href="/admin/spaces" role="menuitem">{t('spaces.chip.all')}</a>
      {info?.owner ? <a href="/admin/spaces?new=1" role="menuitem">{t('spaces.chip.new')}</a> : null}
    </Menu>
  );
}

export function AdminPageLayout({
  brandLabel,
  sidebarLabel,
  navItems,
  currentUser: currentUserProp,
  currentPath,
  portal,
  children,
}: AdminPageLayoutProps) {
  const { t } = useTranslation();
  const session = useOptionalSession();
  const drawer = useNavigationDrawer('860px');
  const sidebar = useSidebarCollapsed();
  const [accountOpen, setAccountOpen] = useState(false);
  const currentUser = currentUserProp ?? session?.currentUser ?? undefined;
  const look = useThemeSettings();
  const brandName = look.platformName.trim() || BRAND_NAME;

  async function handleLogout() {
    try {
      await logout();
    } catch {
      /* ignore */
    }
    if (portal) session?.clearSession();
    window.location.href = portal?.kiosk ? '/badge' : '/login';
  }

  const pathname = currentPath ?? (typeof window !== 'undefined' ? window.location.pathname : '');
  const currentHrefs = new Set(navItems.filter((item) => item.isCurrent).map((item) => item.href));
  const isSidebarItemActive = (item: AdminSidebarNavItem) =>
    isAdminItemActive(item, pathname) || currentHrefs.has(item.href);
  const navSections = portal?.sections ?? getAdminNav(t);
  const breadcrumbs = portal ? buildPortalCrumbs(t, navSections, pathname, navItems) : buildAdminBreadcrumbs(t, pathname, navItems);
  const roleLabel = portal?.roleLabel ?? t('admin.shell.role');
  const [groupChoice, setGroupChoice] = useState<Record<string, boolean>>(readGroupChoice);
  const sectionHasCurrent = (section: AdminSidebarSection) => section.items.some(isSidebarItemActive);
  // A section the person has not touched is open when it holds the current page (and the first one always).
  const isGroupOpen = (section: AdminSidebarSection) => groupChoice[section.id] ?? (section.defaultOpen === true || section.id === 'main' || sectionHasCurrent(section));
  const allOpen = navSections.every(isGroupOpen);
  function saveGroups(next: Record<string, boolean>) {
    setGroupChoice(next);
    try { localStorage.setItem(NAV_GROUPS_KEY, JSON.stringify(next)); } catch { /* the choice just is not remembered */ }
  }
  function toggleGroup(section: AdminSidebarSection) {
    saveGroups({ ...groupChoice, [section.id]: !isGroupOpen(section) });
  }
  function toggleAllGroups() {
    saveGroups(Object.fromEntries(navSections.map((section) => [section.id, !allOpen])));
  }

  return (
    <div className="admin-layout" data-nav={sidebar.navAttribute}>
      <SkipLink label={t('a11y.skipToContent')} />
      <div className="admin-mobile-bar">
        <button
          aria-expanded={drawer.isOpen}
          aria-label={t('a11y.openNav', 'Open navigation')}
          className="admin-hamburger"
          onClick={drawer.open}
          ref={drawer.menuButtonRef}
          type="button"
        >
          ☰
        </button>
        <span className="admin-mobile-brand">{brandName}</span>
      </div>

      {drawer.isOpen && (
        <div
          aria-hidden="true"
          className="admin-drawer-backdrop"
          onClick={drawer.close}
        />
      )}

      <aside
        aria-label={sidebarLabel}
        className={`admin-sidebar${drawer.isOpen ? ' admin-sidebar--open' : ''}`}
        ref={drawer.sidebarRef}
      >
        <div className="admin-sidebar-header">
          <a className="admin-brand" href={portal?.homeHref ?? '/admin'}>
            <span className="admin-brand__logo">{look.logoUrl ? <img alt="" height="28" src={look.logoUrl} style={{ borderRadius: 6, objectFit: 'contain' }} width="28" /> : <ShellIcon name={look.icon ?? 'cap'} />}</span>
            <span className="admin-brand__text">
              <span>{brandName}</span>
              <span className="admin-brand__role" title={brandLabel}>{t('admin.shell.brandSub')}</span>
            </span>
          </a>
          <button
            aria-label={t('a11y.closeNav', 'Close navigation')}
            className="admin-sidebar-close"
            onClick={drawer.close}
            ref={drawer.closeButtonRef}
            type="button"
          >
            ✕
          </button>
        </div>

        <nav className="admin-nav">
          <button className="admin-nav-all" onClick={toggleAllGroups} type="button">
            {allOpen ? t('admin.nav.collapseAll', 'Collapse all') : t('admin.nav.expandAll', 'Expand all')}
          </button>
          {navSections.map((section) => {
            const open = isGroupOpen(section);
            const panelId = `admin-nav-${section.id}`;
            return (
              <div className="admin-nav-section" data-open={open ? 'true' : 'false'} key={section.id}>
                <button
                  aria-controls={panelId}
                  aria-expanded={open}
                  className="admin-nav-section-label"
                  onClick={() => toggleGroup(section)}
                  type="button"
                >
                  <span>{section.label}</span>
                  <span aria-hidden="true" className="admin-nav-section-label__chevron"><ShellIcon name="chevron" /></span>
                </button>
                <div hidden={!open && !sidebar.collapsed} id={panelId}>
                  {section.items.map((item) => (
                    <a
                      aria-current={isSidebarItemActive(item) ? 'page' : undefined}
                      className="admin-nav-link"
                      href={item.href}
                      title={sidebar.collapsed ? item.label : undefined}
                      key={item.href}
                    >
                      <NavIcon name={navIconForHref(item.href)} />
                      <span>{item.label}</span>
                    </a>
                  ))}
                </div>
              </div>
            );
          })}
        </nav>

        <div className="admin-sidebar-footer">
          <SidebarCollapseToggle collapsed={sidebar.collapsed} onToggle={sidebar.toggle} />
          {currentUser ? (
            <div className="admin-sidebar-user">
              <Avatar firstName={currentUser.firstName} lastName={currentUser.lastName ?? undefined} size="sm" />
              <div className="admin-sidebar-user__info">
                <div className="admin-sidebar-user__name">{fullName(currentUser)}</div>
                <div className="admin-sidebar-user__email" title={currentUser.email}>{roleLabel}</div>
              </div>
            </div>
          ) : null}
          <div className="admin-sidebar-footer__mobile-actions">
            {portal?.kiosk ? null : <AccountSwitcher />}
            <LanguageSwitcher />
            {portal?.kiosk ? null : <HelperButtons className="admin-sidebar-logout" />}
            <button
              className="admin-sidebar-logout"
              onClick={() => { void handleLogout(); }}
              type="button"
            >
              {t(portal?.kiosk ? 'badge.kiosk.finish' : 'nav.logout')}
            </button>
          </div>
        </div>
      </aside>

      <header className="admin-topheader">
        <button
          aria-label={sidebar.collapsed ? t('a11y.expandNav', 'Expand menu') : t('a11y.collapseNav', 'Collapse menu')}
          aria-pressed={sidebar.collapsed}
          className="shell-btn shell-btn--square admin-topheader__menu"
          onClick={sidebar.toggle}
          type="button"
        >
          <ShellIcon name="menu" />
        </button>
        <nav aria-label={t('a11y.breadcrumb', 'Breadcrumb')} className="admin-breadcrumbs">
          <ol>
            {breadcrumbs.map((crumb, index) => {
              const isLast = index === breadcrumbs.length - 1;
              return (
                <li key={`${crumb.label}-${index}`}>
                  {isLast ? (
                    <span aria-current="page">{crumb.label}</span>
                  ) : crumb.href ? (
                    <a href={crumb.href}>{crumb.label}</a>
                  ) : (
                    <span>{crumb.label}</span>
                  )}
                </li>
              );
            })}
          </ol>
        </nav>
        <div className="admin-topheader__actions">
          {portal ? null : <WorkspaceChip organizationId={currentUser?.organizationId} />}
          {portal?.kiosk ? <span role="status">{t('badge.kiosk.notice')}</span> : <ShellSearch sections={navSections} />}
          {/* PR 302 review fix: was a static, non-interactive bell emoji -- admins (the primary
              recipients of e.g. checklist_session_observer_unavailable) never saw an in-app alert
              for their own notifications unless they happened to visit a /learn route. */}
          <NotificationBell />
          <LanguageSwitcher />
          {portal?.kiosk ? null : <HelperButtons />}
          {currentUser && !portal?.kiosk ? (
            <>
              <button aria-haspopup="dialog" aria-label={`${fullName(currentUser)} ${roleLabel}`.trim()} className="shell-profile" onClick={() => setAccountOpen(true)} type="button">
                <Avatar decorative firstName={currentUser.firstName} lastName={currentUser.lastName ?? undefined} size="sm" />
                <span className="shell-profile__text">
                  <span className="shell-profile__name">{fullName(currentUser)}</span>{' '}
                  <span className="shell-profile__role">{roleLabel}</span>
                </span>
              </button>
              {accountOpen ? <AccountDialog onClose={() => setAccountOpen(false)} onLogout={() => { void handleLogout(); }} settingsHref={portal?.settingsHref ?? '/admin/appearance'} /> : null}
            </>
          ) : (
            <button className="admin-topheader__logout" onClick={() => { void handleLogout(); }} style={portal?.kiosk ? { minHeight: 56, fontSize: '1.1rem' } : undefined} type="button">{t(portal?.kiosk ? 'badge.kiosk.finish' : 'nav.logout')}</button>
          )}
        </div>
      </header>

      <main className="admin-shell" id="main-content" tabIndex={-1}>
        <div className="admin-shell__inner">{children}<AuthorshipNote /></div>
      </main>
      {portal?.below}
    </div>
  );
}

// ── OrgStructureTabs ─────────────────────────────────────────────────────────

export type OrgStructureTabKey = 'departments' | 'positions' | 'positionCourses' | 'groups' | 'competencies' | 'assignmentRules' | 'importHistory';

const ORG_STRUCTURE_TABS: readonly { key: OrgStructureTabKey; href: string; labelKey: string; fallback: string }[] = [
  { key: 'departments', href: '/admin/departments', labelKey: 'admin.nav.departments', fallback: 'Departments' },
  { key: 'positions', href: '/admin/positions', labelKey: 'admin.nav.positions', fallback: 'Positions' },
  { key: 'positionCourses', href: '/admin/position-courses', labelKey: 'admin.nav.positionCourses', fallback: 'Position courses' },
  { key: 'groups', href: '/admin/groups', labelKey: 'admin.nav.groups', fallback: 'Groups' },
  { key: 'competencies', href: '/admin/competencies', labelKey: 'admin.nav.competencies', fallback: 'Competencies' },
  { key: 'assignmentRules', href: '/admin/assignment-rules', labelKey: 'admin.nav.assignmentRules', fallback: 'Auto-assignment' },
  { key: 'importHistory', href: '/admin/org-structure-tools', labelKey: 'admin.nav.orgStructureTools', fallback: 'Import & history' },
];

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
      {primary || more ? <div className="admin-header-actions">{primary}{more ? <MoreMenu label={more.label}>{more.children}</MoreMenu> : null}</div> : null}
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
