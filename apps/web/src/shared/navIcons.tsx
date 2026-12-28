import type { ReactNode } from 'react';

/** Sidebar navigation icons shared by the admin and workspace shells (UI refresh PR 310). */
export type NavIconName =
  | 'dashboard'
  | 'courses'
  | 'lessons'
  | 'materials'
  | 'assessments'
  | 'checklists'
  | 'users'
  | 'assignments'
  | 'results'
  | 'orgStructure'
  | 'roles'
  | 'appearance'
  | 'audit'
  | 'lock'
  | 'home'
  | 'progress'
  | 'certificates'
  | 'notifications'
  | 'profile'
  | 'team'
  | 'overdue'
  | 'reports'
  | 'workplaces'
  | 'map'
  | 'task'
  | 'folder'
  | 'layers'
  | 'pie'
  | 'sheet'
  | 'key'
  | 'bot'
  | 'bell'
  | 'list'
  | 'sparkle'
  | 'upload'
  | 'star'
  | 'palette'
  | 'sitemap'
  | 'cap'
  | 'qr'
  | 'shield'
  | 'building'
  | 'help';

const ICON_PATHS: Record<NavIconName, ReactNode> = {
  building: <path d="M3 21h18M5 21V7l8-4v18M19 21V11l-6-4M9 9v.01M9 13v.01M9 17v.01" />,
  dashboard: <path d="M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z" />,
  courses: <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5zM4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5" />,
  lessons: <path d="M9 11l3 3 8-8M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9" />,
  materials: <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />,
  assessments: <path d="M9 11l3 3 8-8M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9" />,
  checklists: <path d="M20 6L9 17l-5-5" />,
  users: <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />,
  assignments: <path d="M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" />,
  results: <path d="M18 20V10M12 20V4M6 20v-6" />,
  orgStructure: <path d="M9 2h6v6H9zM2 16h6v6H2zM16 16h6v6h-6zM12 8v4M5 16v-4h14v4" />,
  roles: <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />,
  appearance: <path d="M12 22a10 10 0 1 1 10-10c0 3-2 4-4 4h-2a2 2 0 0 0-1 3.7c.6.6.2 2.3-3 2.3zM7.5 11.5h.01M10.5 7.5h.01M15.5 8.5h.01" />,
  lock: <path d="M19 11H5a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2zM7 11V7a5 5 0 0 1 10 0v4" />,
  audit: <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />,
  home: <path d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3V10.5Z" />,
  progress: <path d="M3 17l6-6 4 4 8-8M15 7h6v6" />,
  certificates: <path d="M12 15a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM8.21 13.89L7 23l5-3 5 3-1.21-9.12" />,
  notifications: <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 0 1-3.46 0" />,
  profile: <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8" />,
  team: <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />,
  overdue: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 3" />
    </>
  ),
  reports: <path d="M3 3h18v18H3zM3 9h18M3 15h18M9 3v18" />,
  workplaces: (
    <>
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <path d="M14 14h3v3h-3zM20 14v.01M14 20v.01M20 20v.01" />
    </>
  ),
  map: <path d="M12 22s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z" />,
  task: <path d="M9 11l3 3 8-8M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9" />,
  folder: <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />,
  layers: <path d="M12 2L2 7l10 5 10-5zM2 17l10 5 10-5M2 12l10 5 10-5" />,
  pie: <path d="M21 12A9 9 0 1 1 12 3v9zM15 3.5A9 9 0 0 1 20.5 9H15z" />,
  sheet: <path d="M3 3h18v18H3zM3 9h18M3 15h18M9 3v18" />,
  key: <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.78 7.78 5.5 5.5 0 0 1 7.78-7.78zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4" />,
  bot: <path d="M12 8V4M8 4h8M4 12a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM9 15h.01M15 15h.01M2 14v2M22 14v2" />,
  bell: <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 0 1-3.46 0" />,
  list: <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />,
  sparkle: <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.7 2.3L22 19l-2.3.7L19 22l-.7-2.3L16 19l2.3-.7z" />,
  upload: <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12" />,
  star: <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z" />,
  palette: <path d="M12 22a10 10 0 1 1 10-10c0 3-2 4-4 4h-2a2 2 0 0 0-1 3.7c.6.6.2 2.3-3 2.3zM7.5 11.5h.01M10.5 7.5h.01M15.5 8.5h.01" />,
  sitemap: <path d="M9 2h6v6H9zM2 16h6v6H2zM16 16h6v6h-6zM12 8v4M5 16v-4h14v4" />,
  cap: <path d="M22 10L12 5 2 10l10 5zM6 12v5c3 3 9 3 12 0v-5" />,
  shield: <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />,
  qr: <path d="M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z" />,
  help: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9.5a2.5 2.5 0 1 1 3.6 2.2c-.7.4-1.1 1-1.1 1.8M12 17h.01" />
    </>
  ),
};

/** Icon for a sidebar destination, keyed by its route. Unknown routes fall back to `dashboard`. */
const ICON_BY_HREF: Record<string, NavIconName> = {
  '/admin': 'dashboard',
  '/admin/bi': 'dashboard',
  '/admin/courses': 'courses',
  '/admin/lessons': 'task',
  '/admin/longreads': 'layers',
  '/admin/materials': 'folder',
  '/admin/material-projects': 'layers',
  '/admin/assessments': 'assessments',
  '/admin/checklists': 'checklists',
  '/admin/users': 'users', '/admin/employee-card': 'profile', '/admin/team': 'team', '/admin/badge': 'shield',
  '/admin/assignments': 'assignments',
  '/admin/results': 'results',
  '/admin/reviews': 'assessments',
  '/admin/analytics': 'pie',
  '/admin/reports': 'sheet',
  '/admin/departments': 'sitemap',
  '/admin/roles': 'users',
  '/admin/custom-roles': 'key',
  '/admin/appearance': 'palette',
  '/admin/security': 'lock',
  '/admin/password-policy': 'lock',
  '/admin/ai': 'bot',
  '/admin/audit-log': 'list',
  '/admin/whats-new': 'star',
  '/admin/notifications': 'bell',
  '/admin/escalation': 'bell',
  '/admin/workplaces': 'qr',
  '/admin/spaces': 'building',
  '/admin/geo-map': 'map',
  '/admin/positions': 'sitemap',
  '/admin/assignment-rules': 'sparkle',
  '/admin/user-fields': 'list',
  '/admin/users/import': 'upload',
  '/admin/checklists/live': 'checklists',
  '/admin/checklists/sessions': 'checklists',
  '/admin/certificates': 'certificates',
  '/manager/assessments': 'assessments',
  '/manager/longreads': 'layers',
  '/learn': 'home',
  '/learn/courses': 'courses',
  '/learn/assignments': 'assignments',
  '/learn/assessments': 'assessments',
  '/learn/checklists': 'checklists',
  '/learn/progress': 'progress',
  '/learn/certificates': 'certificates',
  '/learn/notifications': 'notifications',
  '/learn/profile': 'profile',
  '/instructor/dashboard': 'dashboard',
  '/instructor/courses': 'courses',
  '/instructor/checklists': 'checklists',
  '/instructor/reviews': 'checklists',
  '/manager/dashboard': 'dashboard',
  '/manager/team': 'team',
  '/manager/overdue': 'overdue',
  '/manager/reports': 'reports',
  '/manager/checklists': 'checklists',
  '/learn/materials': 'assessments',
  '/mentor': 'assessments',
  '/profile': 'profile',
};

export function navIconForHref(href: string): NavIconName {
  return ICON_BY_HREF[href] ?? 'dashboard';
}

export function NavIcon({ name, className = 'nav-icon' }: { name: NavIconName; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      data-icon={name}
      fill="none"
      focusable="false"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="2"
      viewBox="0 0 24 24"
    >
      {ICON_PATHS[name]}
    </svg>
  );
}
