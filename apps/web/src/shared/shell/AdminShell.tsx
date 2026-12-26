import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';

import { HelperButtons } from '../../features/helper/HelperButtons.js';
import { AccountDialog } from '../accountDialog.js';
import { AccountSwitcher } from '../accountSwitcher.js';
import { AuthorshipNote } from '../AuthorshipNote.js';
import { LanguageSwitcher, NotificationBell } from '../learnerLayout.js';
import { logout } from '../logout.js';
import { NavIcon, navIconForHref } from '../navIcons.js';
import { useNavigationDrawer } from '../navigationDrawer.js';
import { useOptionalSession } from '../session.js';
import { useSidebarCollapsed } from '../sidebarCollapse.js';
import { useThemeSettings } from '../theme.js';
import { Avatar, SkipLink } from '../ui.js';
import { activeSidebarItem, matchesPath } from './active.js';
import { CommandPalette } from './CommandPalette.js';
import { buildShellSections, ORG_STRUCTURE_TABS, shellAreaForPath, staffAreaOf, type AdminSidebarNavItem, type AdminSidebarSection, type ShellArea } from './menu.js';
import { KeysDialog, TourDialog } from './ShellDialogs.js';
import { useScrollRestore } from './useScrollRestore.js';
import { ShellIcon } from './ShellIcon.js';
import { Sidebar } from './Sidebar.js';
import { useAccountOwner, useShellCounters } from './useShellData.js';
import { WorkspaceChip } from './WorkspaceChip.js';

const BRAND_NAME = 'LearnSpace';
const NAV_GROUPS_KEY = 'lms.navGroups';
export const OPEN_TOUR_EVENT = 'lms:open-tour';

export type AdminNavItem = {
  label: string;
  href: string;
  isCurrent?: boolean;
};

export type AdminBreadcrumb = { label: string; href?: string };

function readGroupChoice(): Record<string, boolean> {
  try {
    const raw = JSON.parse(localStorage.getItem(NAV_GROUPS_KEY) ?? '{}') as unknown;
    return raw && typeof raw === 'object' ? Object.fromEntries(Object.entries(raw).filter(([, v]) => typeof v === 'boolean')) : {};
  } catch {
    return {};
  }
}

/** Third-level crumbs for routes nested under a sidebar entry, labelled from i18n rather than page props. */
function nestedAdminCrumbs(t: TFunction, pathname: string, ownEntry: boolean): AdminBreadcrumb[] {
  const orgTab = ownEntry ? undefined : ORG_STRUCTURE_TABS.find((tab) => matchesPath(pathname, tab.href));
  if (orgTab) return [{ label: t(orgTab.labelKey, orgTab.fallback), href: orgTab.href }];
  if (pathname.startsWith('/admin/checklists/sessions/')) return [{ label: t('admin.checklists.report.eyebrow', 'Session report') }];
  return [];
}

/** Entries that are a tab of the structure but have their own place in the sidebar: no tab crumb is added for them. */
const OWN_ENTRY_IDS = new Set(['positions', 'assignmentRules', 'sessions']);

/**
 * Breadcrumbs derived from the current route: sidebar section / sidebar entry / nested page. Pages
 * whose route is outside the sidebar fall back to their own `navItems`.
 */
function buildAdminBreadcrumbs(t: TFunction, pathname: string, navItems: readonly AdminNavItem[], sections: readonly AdminSidebarSection[] = buildShellSections(t, shellAreaForPath(pathname) ?? 'admin', { isOwner: true })): AdminBreadcrumb[] {
  const item = activeSidebarItem(sections, pathname);
  const section = item ? sections.find((candidate) => candidate.items.includes(item)) : undefined;
  if (!item || !section) return navItems.map((entry) => ({ label: entry.label, href: entry.href }));
  const crumbs: AdminBreadcrumb[] = [{ label: section.label }, { label: item.label, href: item.href }];
  const nested = nestedAdminCrumbs(t, pathname, Boolean(item.id && OWN_ENTRY_IDS.has(item.id)));
  if (nested.length) return [...crumbs, ...nested];
  if (pathname !== item.href) {
    const page = navItems[navItems.length - 1];
    if (page && page.label !== item.label) crumbs.push({ label: page.label });
  }
  return crumbs;
}

/** The portal shows the page name: its menu entry, and for a page opened from it (a course, a test) the entry as a link first. */
function buildPortalCrumbs(t: TFunction, sections: readonly AdminSidebarSection[], pathname: string, navItems: readonly AdminNavItem[]): AdminBreadcrumb[] {
  const item = activeSidebarItem(sections, pathname);
  if (!item) return navItems.map((entry) => ({ label: entry.label, href: entry.href }));
  if (pathname === item.href) return [{ label: item.label }];
  const page = navItems[navItems.length - 1];
  return [{ label: item.label, href: item.href }, { label: page && page.label !== item.label ? page.label : t('portal.shell.details') }];
}

/** «Last name First name», as in the reference and in the «Switch account» window. */
function fullName(user: { firstName: string; lastName?: string | null }) {
  return [user.lastName, user.firstName].filter(Boolean).join(' ');
}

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

type AdminPageLayoutProps = {
  brandLabel: string;
  sidebarLabel: string;
  navItems: readonly AdminNavItem[];
  currentUser?: { firstName: string; lastName?: string; email: string; organizationId?: string };
  /** Route used for active state and breadcrumbs; defaults to `window.location.pathname`. */
  currentPath?: string;
  /** The learner portal reuses this shell with its own menu, home, role name and kiosk rules. */
  portal?: PortalShell;
  /** The cabinet whose menu is shown; by default the one the route belongs to. */
  area?: ShellArea;
  children: ReactNode;
};

const ROLE_KEY: Record<ShellArea, string> = {
  admin: 'admin.shell.role',
  manager: 'admin.roles.options.manager',
  instructor: 'admin.roles.options.instructor',
  mentor: 'admin.roles.options.mentor',
};

function isTyping(target: EventTarget | null) {
  return target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
}

/** The first entries of the menu as a bar at the bottom of a phone, plus «More» that opens the whole menu. */
function BottomBar({ sections, active, onMore }: { sections: readonly AdminSidebarSection[]; active: AdminSidebarNavItem | null; onMore: () => void }) {
  const { t } = useTranslation();
  // The phone bar of the reference: the dashboard, the courses, the people and the assignments, then «More».
  const all = sections.flatMap((section) => section.items).filter((item) => item.href !== '/profile');
  const wanted = ['dashboard', 'courses', 'users', 'assignments', 'team', 'reviews', 'checklistReview'];
  const picked = wanted.map((id) => all.find((item) => item.id === id)).filter((item): item is AdminSidebarNavItem => Boolean(item));
  const items = [...picked, ...all.filter((item) => !picked.includes(item))].slice(0, 4);
  return (
    <nav aria-label={t('a11y.mainNavigation', 'Main navigation')} className="admin-bottomnav">
      {items.map((item) => (
        <a aria-current={item === active ? 'page' : undefined} href={item.href} key={item.href}>
          <NavIcon name={item.icon ?? navIconForHref(item.href)} />
          <span>{item.label}</span>
        </a>
      ))}
      <button onClick={onMore} type="button"><ShellIcon name="menu" /><span>{t('shell.more')}</span></button>
    </nav>
  );
}

export function AdminPageLayout({ brandLabel, sidebarLabel, navItems, currentUser: currentUserProp, currentPath, portal, area: areaProp, children }: AdminPageLayoutProps) {
  const { t } = useTranslation();
  const session = useOptionalSession();
  const drawer = useNavigationDrawer('860px');
  const sidebar = useSidebarCollapsed();
  const [accountOpen, setAccountOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [keysOpen, setKeysOpen] = useState(false);
  const [tourStep, setTourStep] = useState<number | null>(null);
  const currentUser = currentUserProp ?? session?.currentUser ?? undefined;
  const look = useThemeSettings();
  const brandName = look.platformName.trim() || BRAND_NAME;
  const pathname = currentPath ?? (typeof window !== 'undefined' ? window.location.pathname : '');
  const mainRef = useRef<HTMLElement>(null);
  useScrollRestore(mainRef, `${pathname}${typeof window !== 'undefined' ? window.location.search : ''}`);
  const routeArea = shellAreaForPath(pathname) ?? 'admin';
  const area: ShellArea = areaProp ?? (routeArea === 'admin' ? staffAreaOf(session?.currentUser?.roles) : routeArea);
  const isAdmin = !portal && area === 'admin' && (session?.currentUser?.roles.includes('admin') ?? false);
  const owner = useAccountOwner(!portal && !portal);
  const counters = useShellCounters(isAdmin);
  const navSections = portal?.sections ?? buildShellSections(t, area, { isOwner: owner });
  const active = activeSidebarItem(navSections, pathname);
  const currentHrefs = new Set(navItems.filter((item) => item.isCurrent).map((item) => item.href));
  const markedItem = active ?? navSections.flatMap((section) => section.items).find((item) => currentHrefs.has(item.href)) ?? null;
  const breadcrumbs = portal ? buildPortalCrumbs(t, navSections, pathname, navItems) : buildAdminBreadcrumbs(t, pathname, navItems, navSections);
  const roleLabel = portal?.roleLabel ?? (owner ? t('shell.role.owner') : t(ROLE_KEY[area]));
  const [groupChoice, setGroupChoice] = useState<Record<string, boolean>>(readGroupChoice);
  const sectionHasCurrent = (section: AdminSidebarSection) => markedItem !== null && section.items.includes(markedItem);
  // A section the person has not touched is open when it holds the current page (and the first one always).
  const isGroupOpen = (section: AdminSidebarSection) => groupChoice[section.id] ?? (section.defaultOpen === true || section.id === 'main' || sectionHasCurrent(section));
  const allOpen = navSections.every(isGroupOpen);
  function saveGroups(next: Record<string, boolean>) {
    setGroupChoice(next);
    try { localStorage.setItem(NAV_GROUPS_KEY, JSON.stringify(next)); } catch { /* the choice just is not remembered */ }
  }

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); setPaletteOpen(true); return; }
      if (event.key === '?' && !event.ctrlKey && !event.metaKey && !event.altKey && !isTyping(event.target)) { event.preventDefault(); setKeysOpen(true); }
    }
    const openTour = () => setTourStep(0);
    window.addEventListener('keydown', onKey);
    window.addEventListener(OPEN_TOUR_EVENT, openTour);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener(OPEN_TOUR_EVENT, openTour); };
  }, []);

  async function handleLogout() {
    try {
      await logout();
    } catch {
      /* ignore */
    }
    if (portal) session?.clearSession();
    window.location.href = portal?.kiosk ? '/badge' : '/login';
  }

  const header = (
    <div className="admin-sidebar-header">
      <a className="admin-brand" href={portal?.homeHref ?? navSections[0]?.items[0]?.href ?? '/admin'}>
        <span className="admin-brand__logo">{look.logoUrl ? <img alt="" height="28" src={look.logoUrl} style={{ borderRadius: 6, objectFit: 'contain' }} width="28" /> : <ShellIcon name={look.icon ?? 'cap'} />}</span>
        <span className="admin-brand__text">
          <span>{brandName}</span>
          <span className="admin-brand__role" title={brandLabel}>{t('admin.shell.brandSub')}</span>
        </span>
      </a>
      <button aria-label={t('a11y.closeNav', 'Close navigation')} className="admin-sidebar-close" onClick={drawer.close} ref={drawer.closeButtonRef} type="button">✕</button>
    </div>
  );
  const mobileActions = (
    <div className="admin-sidebar-footer__mobile-actions">
      {portal?.kiosk ? null : <AccountSwitcher />}
      <LanguageSwitcher />
      <button className="admin-sidebar-logout" onClick={() => { void handleLogout(); }} type="button">{t(portal?.kiosk ? 'badge.kiosk.finish' : 'nav.logout')}</button>
    </div>
  );

  return (
    <div className="admin-layout" data-nav={sidebar.navAttribute}>
      <SkipLink label={t('a11y.skipToContent')} />
      {drawer.isOpen && <div aria-hidden="true" className="admin-drawer-backdrop" onClick={drawer.close} />}
      <Sidebar
        activeItem={markedItem}
        allOpen={allOpen}
        collapsed={sidebar.collapsed}
        counters={counters}
        header={header}
        isGroupOpen={isGroupOpen}
        mobileActions={mobileActions}
        navLabel={sidebarLabel}
        onToggleAll={() => saveGroups(Object.fromEntries(navSections.map((section) => [section.id, !allOpen])))}
        onToggleCollapsed={sidebar.toggle}
        onToggleGroup={(section) => saveGroups({ ...groupChoice, [section.id]: !isGroupOpen(section) })}
        open={drawer.isOpen}
        profileHref={portal?.settingsHref ?? '/profile'}
        roleLabel={roleLabel}
        sections={navSections}
        sidebarRef={drawer.sidebarRef}
        user={portal?.kiosk ? undefined : currentUser}
      />
      <header className="admin-topheader">
        <button aria-expanded={drawer.isOpen} aria-label={t('a11y.openNav', 'Open navigation')} className="shell-btn shell-btn--square admin-hamburger" onClick={drawer.open} ref={drawer.menuButtonRef} type="button">
          <ShellIcon name="menu" />
        </button>
        <button aria-label={sidebar.collapsed ? t('a11y.expandNav', 'Expand menu') : t('a11y.collapseNav', 'Collapse menu')} aria-pressed={sidebar.collapsed} className="shell-btn shell-btn--square admin-topheader__menu" onClick={sidebar.toggle} type="button">
          <ShellIcon name="menu" />
        </button>
        <nav aria-label={t('a11y.breadcrumb', 'Breadcrumb')} className="admin-breadcrumbs">
          <ol>
            {breadcrumbs.map((crumb, index) => {
              const isLast = index === breadcrumbs.length - 1;
              return (
                <li key={`${crumb.label}-${index}`}>
                  {isLast ? <span aria-current="page">{crumb.label}</span> : crumb.href ? <a href={crumb.href}>{crumb.label}</a> : <span>{crumb.label}</span>}
                </li>
              );
            })}
          </ol>
        </nav>
        <div className="admin-topheader__actions">
          {portal ? null : <WorkspaceChip organizationId={currentUser?.organizationId} />}
          {portal?.kiosk ? <span role="status">{t('badge.kiosk.notice')}</span> : (
            <button aria-haspopup="dialog" aria-label={t('admin.shell.search')} aria-keyshortcuts="Control+K" className="shell-search" onClick={() => setPaletteOpen(true)} type="button">
              <ShellIcon name="search" />
              <span className="shell-search__hint">{t('admin.shell.search')}</span>
              <kbd className="shell-search__keys">Ctrl K</kbd>
            </button>
          )}
          <NotificationBell />
          <LanguageSwitcher />
          {portal?.kiosk ? null : <HelperButtons className="shell-btn shell-btn--square shell-helper" />}
          {currentUser && !portal?.kiosk ? (
            <>
              <button aria-haspopup="dialog" aria-label={`${t('account.title')}: ${fullName(currentUser)} ${roleLabel}`.trim()} className="shell-profile" onClick={() => setAccountOpen(true)} type="button">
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
      <main className="admin-shell" id="main-content" ref={mainRef} tabIndex={-1}>
        <div className="admin-shell__inner">{children}<AuthorshipNote /></div>
      </main>
      {portal ? portal.below : <BottomBar active={markedItem} onMore={drawer.open} sections={navSections} />}
      {paletteOpen ? <CommandPalette onClose={() => setPaletteOpen(false)} onKeys={() => setKeysOpen(true)} onTour={() => setTourStep(0)} open searchData={isAdmin} sections={navSections} /> : null}
      {keysOpen ? <KeysDialog onClose={() => setKeysOpen(false)} open /> : null}
      {tourStep !== null ? <TourDialog onClose={() => setTourStep(null)} onStep={setTourStep} open step={tourStep} /> : null}
    </div>
  );
}
