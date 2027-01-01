import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { type UserRole } from './apiClient.js';
import { getCurrentUser } from './api/auth.js';
import { useOptionalSession } from './session.js';
import { Menu } from './ui.js';

const ROLE_ORDER: readonly UserRole[] = ['admin', 'instructor', 'mentor', 'manager', 'learner'];

export const ROLE_HOME: Record<UserRole, string> = {
  admin: '/admin',
  instructor: '/instructor/dashboard',
  mentor: '/mentor',
  manager: '/manager/dashboard',
  learner: '/learn',
};

const ROLE_LABEL_KEY: Record<UserRole, string> = {
  admin: 'admin.navLink',
  instructor: 'instructor.navLink',
  mentor: 'mentor.navLink',
  manager: 'manager.navLink',
  learner: 'learner.navLink',
};

/** The first screen of the person's main role (administrator, then instructor, mentor, manager, learner). */
export function getHomePath(roles: UserRole[]): string {
  const role = ROLE_ORDER.find((candidate) => roles.includes(candidate)) ?? 'learner';
  return ROLE_HOME[role];
}

export function getActiveRole(pathname: string): UserRole | null {
  if (pathname === '/admin' || pathname.startsWith('/admin/')) return 'admin';
  if (pathname.startsWith('/instructor')) return 'instructor';
  if (pathname.startsWith('/mentor')) return 'mentor';
  if (pathname.startsWith('/manager')) return 'manager';
  if (pathname.startsWith('/learn')) return 'learner';
  return null;
}

// Every authenticated user can reach the learner area regardless of role.
export function getAvailableRoles(roles: UserRole[]): UserRole[] {
  return ROLE_ORDER.filter((role) => role === 'learner' || roles.includes(role));
}

export function AccountSwitcher({ compact = false }: { compact?: boolean } = {}) {
  const { t } = useTranslation();
  const session = useOptionalSession();
  const [fallbackRoles, setFallbackRoles] = useState<UserRole[] | null>(null);
  const roles = session ? session.currentUser?.roles ?? null : fallbackRoles;

  useEffect(() => {
    if (session) return;
    let mounted = true;
    void getCurrentUser().then((user) => { if (mounted) setFallbackRoles(user.roles); }).catch(() => { if (mounted) setFallbackRoles(null); });
    return () => { mounted = false; };
  }, [session]);

  if (!roles) return null;

  const available = getAvailableRoles(roles);
  if (available.length < 2) return null;

  const activeRole = getActiveRole(typeof window !== 'undefined' ? window.location.pathname : '');

  return (
    <Menu
      align={compact ? 'end' : 'start'}
      ariaLabel={compact ? t('accountSwitcher.button') : undefined}
      buttonClassName="account-switcher__btn"
      className="account-switcher"
      label={compact ? (
        <svg aria-hidden="true" fill="none" height="20" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24" width="20"><path d="M7 7h13l-3-3M17 17H4l3 3" /></svg>
      ) : t('accountSwitcher.button')}
    >
        <div className="account-switcher__menu">
          {available.map((role) => (
            <a
              className={`account-switcher__option${role === activeRole ? ' account-switcher__option--active' : ''}`}
              aria-current={role === activeRole ? 'page' : undefined}
              href={ROLE_HOME[role]}
              key={role}
              role="menuitem"
            >
              {t(ROLE_LABEL_KEY[role])}
            </a>
          ))}
          {roles.includes('admin') ? <a className="account-switcher__option" href="/admin/users" role="menuitem">{t('viewAs.menuItem')}</a> : null}
        </div>
    </Menu>
  );
}
