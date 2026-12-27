import type { DepartmentManagerType, EffectiveDepartmentManager } from '../../shared/api/department-managers.js';

type Named = { firstName: string; lastName: string | null; email: string };

export function formatManagerUserName(user: Named): string {
  return [user.firstName, user.lastName].filter(Boolean).join(' ') || user.email;
}

export function managersOfType(managers: EffectiveDepartmentManager[], type: DepartmentManagerType): EffectiveDepartmentManager[] {
  return managers.filter((manager) => manager.type === type);
}

/** Primary first. */
export function sortManagersForDisplay(managers: EffectiveDepartmentManager[]): EffectiveDepartmentManager[] {
  return [...managers].sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary));
}
