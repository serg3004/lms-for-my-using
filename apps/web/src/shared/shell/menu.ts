import type { TFunction } from 'i18next';

import type { NavIconName } from '../navIcons.js';

/** One entry of the sidebar. `counter` ties it to a red number of `/reports/shell-counters`. */
export type AdminSidebarNavItem = {
  label: string;
  href: string;
  /** Stable name of the entry (used for counters and tests). */
  id?: string;
  icon?: NavIconName;
  /** Active only on exactly this route (the portal home). */
  exact?: boolean;
  /** Extra path prefixes (besides `href` itself) that should mark this sidebar link as active. */
  activePrefixes?: readonly string[];
  counter?: 'invitedUsers' | 'overdueAssignments' | 'reviewsPending';
  /** A red number in a warning colour, as «Assignments» in the reference. */
  tone?: 'bad';
};

export type AdminSidebarSection = {
  id: string;
  label: string;
  items: readonly AdminSidebarNavItem[];
  defaultOpen?: boolean;
};

export type ShellArea = 'admin' | 'manager' | 'instructor' | 'mentor';

/** Routes grouped under the single «Organizational structure» sidebar entry and its in-page tabs. */
const ORG_STRUCTURE_TAB_ROUTES = [
  '/admin/departments',
  '/admin/positions',
  '/admin/position-courses',
  '/admin/groups',
  '/admin/competencies',
  '/admin/assignment-rules',
  '/admin/org-structure-tools',
] as const;

/** The two tabs of the structure that have their own entry in the sidebar, as in the reference. */
const OWN_ENTRY_TABS: readonly string[] = ['/admin/positions', '/admin/assignment-rules'];
const ORG_ENTRY_PREFIXES = ORG_STRUCTURE_TAB_ROUTES.filter((route) => !OWN_ENTRY_TABS.includes(route));

/** The order and the names of the sections of the reference sidebar. */
const SECTION_IDS = ['account', 'main', 'learning', 'people', 'analytics', 'workplaces', 'studio', 'organization', 'access', 'system', 'help'] as const;
type SectionId = (typeof SECTION_IDS)[number];

type Entry = AdminSidebarNavItem & { section: SectionId };

function sectionLabel(t: TFunction, id: SectionId) {
  return t(`shell.section.${id}`);
}

function withoutSection(entry: Entry): AdminSidebarNavItem {
  const { section, ...item } = entry;
  void section;
  return item;
}

function group(t: TFunction, entries: readonly Entry[]): AdminSidebarSection[] {
  return SECTION_IDS.flatMap((id) => {
    const items = entries.filter((entry) => entry.section === id).map((entry) => withoutSection(entry));
    return items.length ? [{ id, label: sectionLabel(t, id), items }] : [];
  });
}

function adminEntries(t: TFunction, isOwner: boolean): Entry[] {
  return [
    ...(isOwner ? [{ section: 'account' as const, id: 'spaces', label: t('spaces.nav.title'), href: '/admin/spaces', icon: 'cap' as const }] : []),
    { section: 'main', id: 'dashboard', label: t('admin.nav.dashboard', 'Dashboard'), href: '/admin', icon: 'dashboard' },
    { section: 'main', id: 'bi', label: t('admin.nav.bi', 'Unified dashboard'), href: '/admin/bi', icon: 'dashboard' },
    { section: 'learning', id: 'courses', label: t('admin.nav.courses', 'Courses'), href: '/admin/courses', icon: 'courses' },
    { section: 'learning', id: 'lessons', label: t('admin.nav.lessons', 'Lessons'), href: '/admin/lessons', icon: 'task' },
    { section: 'learning', id: 'certificates', label: t('admin.nav.certificates', 'Certificates'), href: '/admin/certificates', icon: 'certificates' },
    { section: 'learning', id: 'materials', label: t('admin.nav.materials', 'Materials'), href: '/admin/materials', icon: 'folder' },
    { section: 'learning', id: 'materialProjects', label: t('admin.nav.materialProjects', 'Learning materials'), href: '/admin/material-projects', icon: 'layers' },
    { section: 'people', id: 'users', label: t('admin.nav.users', 'Users'), href: '/admin/users', icon: 'users', counter: 'invitedUsers' },
    { section: 'people', id: 'assignments', label: t('admin.nav.assignments', 'Assignments'), href: '/admin/assignments', icon: 'assignments', counter: 'overdueAssignments', tone: 'bad' },
    { section: 'people', id: 'results', label: t('admin.nav.results', 'Results'), href: '/admin/results', icon: 'results' },
    { section: 'people', id: 'reviews', label: t('admin.nav.reviews', 'Review of works'), href: '/admin/reviews', icon: 'checklists', counter: 'reviewsPending' },
    { section: 'people', id: 'employeeCard', label: t('people.nav.employeeCard'), href: '/admin/employee-card', icon: 'profile' },
    { section: 'people', id: 'team', label: t('people.nav.team'), href: '/admin/team', icon: 'team' },
    { section: 'analytics', id: 'geoMap', label: t('admin.nav.geoMap', 'Check map'), href: '/admin/geo-map', icon: 'map' },
    { section: 'analytics', id: 'analytics', label: t('admin.nav.analytics', 'Analytics'), href: '/admin/analytics', icon: 'pie' },
    { section: 'analytics', id: 'reports', label: t('admin.nav.reportLibrary', 'Reports'), href: '/admin/reports', icon: 'sheet' },
    { section: 'workplaces', id: 'badge', label: t('people.nav.badge'), href: '/admin/badge', icon: 'shield' },
    { section: 'workplaces', id: 'workplaces', label: t('admin.nav.workplaces', 'Workplace QR codes'), href: '/admin/workplaces', icon: 'qr' },
    { section: 'workplaces', id: 'notifications', label: t('admin.nav.notifications', 'Notifications'), href: '/admin/notifications', icon: 'bell' },
    { section: 'studio', id: 'longreads', label: t('shell.entry.longread'), href: '/admin/longreads', icon: 'layers' },
    { section: 'studio', id: 'checklists', label: t('shell.entry.checklist'), href: '/admin/checklists', icon: 'checklists' },
    { section: 'studio', id: 'assessments', label: t('shell.entry.test'), href: '/admin/assessments', icon: 'task' },
    { section: 'studio', id: 'sessions', label: t('shell.entry.sessions'), href: '/admin/checklists/sessions', icon: 'checklists' },
    { section: 'organization', id: 'orgStructure', label: t('admin.nav.orgStructure', 'Organizational structure'), href: ORG_STRUCTURE_TAB_ROUTES[0], activePrefixes: ORG_ENTRY_PREFIXES, icon: 'sitemap' },
    { section: 'organization', id: 'positions', label: t('shell.entry.positions'), href: '/admin/positions', icon: 'sitemap' },
    { section: 'organization', id: 'assignmentRules', label: t('shell.entry.assignmentRules'), href: '/admin/assignment-rules', icon: 'sparkle' },
    { section: 'organization', id: 'userFields', label: t('shell.entry.userFields'), href: '/admin/user-fields', icon: 'list' },
    { section: 'organization', id: 'usersImport', label: t('shell.entry.usersImport'), href: '/admin/users/import', icon: 'upload' },
    { section: 'access', id: 'roles', label: t('admin.nav.roles', 'Roles'), href: '/admin/roles', icon: 'users' },
    { section: 'access', id: 'customRoles', label: t('admin.nav.customRoles', 'Roles and permissions'), href: '/admin/custom-roles', icon: 'key' },
    { section: 'access', id: 'passwordPolicy', label: t('passwordPolicy.navTitle'), href: '/admin/password-policy', icon: 'lock' },
    { section: 'access', id: 'security', label: t('security.navTitle'), href: '/admin/security', icon: 'lock' },
    { section: 'access', id: 'auditLog', label: t('admin.nav.auditLog', 'Audit log'), href: '/admin/audit-log', icon: 'list' },
    { section: 'system', id: 'appearance', label: t('admin.nav.themeSettings', 'Theme settings'), href: '/admin/appearance', icon: 'palette' },
    { section: 'system', id: 'ai', label: t('ai.navTitle'), href: '/admin/ai', icon: 'bot' },
    { section: 'system', id: 'escalation', label: t('admin.nav.escalation', 'Notifications and escalations'), href: '/admin/escalation', icon: 'bell' },
    { section: 'system', id: 'profile', label: t('learner.profileTitle'), href: '/profile', icon: 'profile' },
    { section: 'help', id: 'whatsNew', label: t('admin.nav.whatsNew', "What's new"), href: '/admin/whats-new', icon: 'star' },
  ];
}

/** Stages 28.2–28.4: the pages of «Главное», «Обучение», «Люди» and «Бейдж и QR» every member of the staff has, as in the reference. */
const STAFF_ENTRY_IDS: readonly string[] = ['dashboard', 'bi', 'courses', 'lessons', 'certificates', 'materials', 'materialProjects', 'users', 'employeeCard', 'team', 'badge'];

/** The shared entries; the start page of the role keeps the dashboard lit, and so does the team of the manager's old address. */
function staffEntries(t: TFunction, area: Exclude<ShellArea, 'admin'>): Entry[] {
  const prefixes: Record<string, readonly string[]> = { dashboard: [`/${area}/dashboard`], team: area === 'manager' ? ['/manager/team'] : [] };
  return adminEntries(t, false).filter((entry) => STAFF_ENTRY_IDS.includes(entry.id!)).map(({ counter, tone, ...entry }) => {
    void counter;
    void tone;
    return { ...entry, ...(prefixes[entry.id!]?.length ? { activePrefixes: prefixes[entry.id!] } : {}) };
  });
}

/** The cabinet of a manager: the shared pages, then the overdue, the reports and the studio the manager is allowed to read. */
function managerEntries(t: TFunction): Entry[] {
  return [
    ...staffEntries(t, 'manager'),
    { section: 'people', id: 'overdue', label: t('manager.navOverdue'), href: '/manager/overdue', icon: 'overdue' },
    { section: 'analytics', id: 'reports', label: t('manager.navReports'), href: '/manager/reports', icon: 'sheet' },
    { section: 'studio', id: 'checklists', label: t('manager.navChecklists'), href: '/manager/checklists', icon: 'checklists' },
    { section: 'studio', id: 'assessments', label: t('manager.navAssessments'), href: '/manager/assessments', icon: 'assessments' },
    { section: 'studio', id: 'longreads', label: t('manager.navLongreads'), href: '/manager/longreads', icon: 'layers' },
    { section: 'system', id: 'profile', label: t('learner.profileTitle'), href: '/profile', icon: 'profile' },
    { section: 'help', id: 'whatsNew', label: t('admin.nav.whatsNew', "What's new"), href: '/admin/whats-new', icon: 'star' },
  ];
}

function instructorEntries(t: TFunction): Entry[] {
  return [
    ...staffEntries(t, 'instructor'),
    { section: 'learning', id: 'myCourses', label: t('instructor.navMyCourses'), href: '/instructor/courses', icon: 'courses' },
    { section: 'people', id: 'reviews', label: t('admin.nav.reviews', 'Review of works'), href: '/instructor/reviews', icon: 'assessments' },
    { section: 'studio', id: 'checklists', label: t('instructor.navChecklists'), href: '/instructor/checklists', icon: 'checklists' },
    { section: 'system', id: 'profile', label: t('learner.profileTitle'), href: '/profile', icon: 'profile' },
  ];
}

function mentorEntries(t: TFunction): Entry[] {
  return [
    ...staffEntries(t, 'mentor'),
    { section: 'people', id: 'checklistReview', label: t('checklistReview.title', 'Checklist review'), href: '/mentor', icon: 'assessments', exact: true },
    { section: 'system', id: 'profile', label: t('learner.profileTitle'), href: '/profile', icon: 'profile' },
  ];
}

/** The sidebar of a cabinet: the same sections, names and order as the reference, with the pages that role has today. */
export function buildShellSections(t: TFunction, area: ShellArea, options: { isOwner?: boolean } = {}): AdminSidebarSection[] {
  if (area === 'manager') return group(t, managerEntries(t));
  if (area === 'instructor') return group(t, instructorEntries(t));
  if (area === 'mentor') return group(t, mentorEntries(t));
  return group(t, adminEntries(t, options.isOwner === true));
}

/** The cabinet of a person on a page shared by the staff (`/admin/…`): an administrator's, otherwise that of their own role. */
export function staffAreaOf(roles: readonly string[] | undefined): ShellArea {
  if (!roles || roles.includes('admin')) return 'admin';
  return (['manager', 'instructor', 'mentor'] as const).find((role) => roles.includes(role)) ?? 'admin';
}

/** The cabinet a route belongs to. */
export function shellAreaForPath(pathname: string): ShellArea | null {
  if (pathname === '/admin' || pathname.startsWith('/admin/')) return 'admin';
  if (pathname === '/manager' || pathname.startsWith('/manager/')) return 'manager';
  if (pathname === '/instructor' || pathname.startsWith('/instructor/')) return 'instructor';
  if (pathname === '/mentor' || pathname.startsWith('/mentor/')) return 'mentor';
  return null;
}

export type OrgStructureTabKey = 'departments' | 'positions' | 'positionCourses' | 'groups' | 'competencies' | 'assignmentRules' | 'importHistory';

export const ORG_STRUCTURE_TABS: readonly { key: OrgStructureTabKey; href: string; labelKey: string; fallback: string }[] = [
  { key: 'departments', href: '/admin/departments', labelKey: 'admin.nav.departments', fallback: 'Departments' },
  { key: 'positions', href: '/admin/positions', labelKey: 'admin.nav.positions', fallback: 'Positions' },
  { key: 'positionCourses', href: '/admin/position-courses', labelKey: 'admin.nav.positionCourses', fallback: 'Position courses' },
  { key: 'groups', href: '/admin/groups', labelKey: 'admin.nav.groups', fallback: 'Groups' },
  { key: 'competencies', href: '/admin/competencies', labelKey: 'admin.nav.competencies', fallback: 'Competencies' },
  { key: 'assignmentRules', href: '/admin/assignment-rules', labelKey: 'admin.nav.assignmentRules', fallback: 'Auto-assignment' },
  { key: 'importHistory', href: '/admin/org-structure-tools', labelKey: 'admin.nav.orgStructureTools', fallback: 'Import & history' },
];
