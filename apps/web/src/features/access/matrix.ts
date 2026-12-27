import { canChange, DEFAULT_HOLDERS, RIGHT_KEYS, SYSTEM_ROLES, type RightKey, type SystemRole } from '@lms/shared/role-rights';

import type { RightChange, RoleColumn } from '../../shared/api/roleRights.js';

/** The ticks of every column, by column key. */
export type Draft = Record<string, ReadonlySet<RightKey>>;

export const toDraft = (roles: readonly RoleColumn[]): Draft => Object.fromEntries(roles.map((role) => [role.key, new Set(role.rights)]));

const kindOf = (role: RoleColumn): SystemRole | 'custom' => (role.system ? (role.key as SystemRole) : 'custom');
export const editable = (role: RoleColumn, right: RightKey) => canChange(kindOf(role), right);

/** Sets the given rights of a column where they may be changed; the others stay. */
export function withRights(draft: Draft, role: RoleColumn, rights: readonly RightKey[], on: boolean): Draft {
  const next = new Set(draft[role.key]);
  for (const right of rights) {
    if (!editable(role, right)) continue;
    if (on) next.add(right);
    else next.delete(right);
  }
  return { ...draft, [role.key]: next };
}

/** «Скопировать права»: the target takes the source's ticks in every cell it may change. */
export function copyRights(draft: Draft, source: string, target: RoleColumn): Draft {
  const from = draft[source] ?? new Set<RightKey>();
  return withRights(withRights(draft, target, RIGHT_KEYS.filter((right) => from.has(right)), true), target, RIGHT_KEYS.filter((right) => !from.has(right)), false);
}

/** «Вернуть стандартные»: the built-in roles as installed; custom roles stay as they are. */
export function standardRights(draft: Draft): Draft {
  const next = { ...draft };
  for (const role of SYSTEM_ROLES) next[role] = new Set(RIGHT_KEYS.filter((right) => DEFAULT_HOLDERS[right].includes(role)));
  return next;
}

export function changesOf(roles: readonly RoleColumn[], draft: Draft): RightChange[] {
  return roles.flatMap((role) => {
    const before = new Set(role.rights);
    const now = draft[role.key] ?? before;
    return RIGHT_KEYS.filter((right) => before.has(right) !== now.has(right)).map((right) => ({ role: role.key, right, granted: now.has(right) }));
  });
}
