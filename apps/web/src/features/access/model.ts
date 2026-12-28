import type { SystemRole } from '@lms/shared/role-rights';
import type { TFunction } from 'i18next';

import type { RoleColumn } from '../../shared/api/roleRights.js';

/** The colours of the reference: the built-in roles, then the swatches of a custom one. */
const SYSTEM_COLORS: Record<SystemRole, string> = { admin: '#4f46e5', manager: '#0369a1', instructor: '#6d28d9', mentor: '#d97706', learner: '#067647' };
export const SWATCHES = ['#4f46e5', '#0369a1', '#0f766e', '#067647', '#d97706', '#be185d', '#6d28d9', '#b91c1c', '#667085'];
export const DEFAULT_COLOR = '#d97706';

export const roleName = (t: TFunction, role: RoleColumn) => (role.system ? t(`access.role.${role.key}`) : role.name ?? '');
export const roleColor = (role: RoleColumn) => (role.system ? SYSTEM_COLORS[role.key as SystemRole] : role.color ?? '#667085');
