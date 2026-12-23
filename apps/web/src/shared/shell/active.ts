import type { AdminSidebarNavItem, AdminSidebarSection } from './menu.js';

export function matchesPath(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/** The prefix with which the item claims a route; the longest claim wins, so a nested page does not light two entries. */
function claimLength(item: AdminSidebarNavItem, pathname: string): number {
  if (item.exact || item.href === '/admin') return pathname === item.href ? item.href.length : 0;
  return [item.href, ...(item.activePrefixes ?? [])].reduce((best, prefix) => (matchesPath(pathname, prefix) ? Math.max(best, prefix.length) : best), 0);
}

/** The one entry of the sidebar that belongs to the route (the dashboard only exactly), or null. */
export function activeSidebarItem(sections: readonly AdminSidebarSection[], pathname: string): AdminSidebarNavItem | null {
  let best: AdminSidebarNavItem | null = null;
  let bestLength = 0;
  for (const item of sections.flatMap((section) => section.items)) {
    const length = claimLength(item, pathname);
    if (length > bestLength) { best = item; bestLength = length; }
  }
  return best;
}
