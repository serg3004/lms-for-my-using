import type { PrismaService } from '../../database/prisma.service.js';
import type { ListUsersQuery } from './users.schemas.js';

export const userSelect = {
  id: true,
  organizationId: true,
  email: true,
  firstName: true,
  lastName: true,
  middleName: true,
  position: true,
  shift: true,
  phone: true,
  status: true,
  locale: true,
  timezone: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
  memberships: {
    select: { role: true },
    orderBy: { createdAt: 'asc' as const },
  },
} as const;

/** The list also shows the department (the main one, else the oldest current one). */
export const listSelect = {
  ...userSelect,
  departmentMemberships: {
    where: { effectiveTo: null },
    select: { department: { select: { id: true, name: true } }, position: { select: { id: true, title: true } } },
    orderBy: [{ isPrimary: 'desc' as const }, { createdAt: 'asc' as const }],
    take: 1,
  },
  /** Stage 28.4: the groups the person is in (the edit window shows and changes them). */
  groupMemberships: { where: { deletedAt: null }, select: { group: { select: { id: true, name: true } } }, orderBy: { createdAt: 'asc' as const } },
};

/** Stage 28.4: the filters of the people list that need the database: role, department (with its sub-departments) and group; `field` is the custom-field filter. */
export type UserListExtra = { role?: ListUsersQuery['role'] | undefined; departmentId?: string | undefined; groupId?: string | undefined; field?: { key: string; value: string } | undefined; oldestFirst?: boolean | undefined };

/** The department and the departments below it (the tree is small: a plain walk over `parentId`). */
export async function departmentWithChildren(prisma: PrismaService, organizationId: string, departmentId: string): Promise<string[]> {
  const departments = await prisma.department.findMany({ where: { organizationId }, select: { id: true, parentId: true } });
  const ids = new Set([departmentId]);
  for (let grew = true; grew;) {
    grew = false;
    for (const item of departments) if (item.parentId && ids.has(item.parentId) && !ids.has(item.id)) { ids.add(item.id); grew = true; }
  }
  return [...ids];
}

/** What a list row shows of the department: the select above, flattened. */
export function withDepartment<T extends { departmentMemberships: Array<{ department: { id: string; name: string }; position?: { id: string; title: string } | null }>; groupMemberships: Array<{ group: { id: string; name: string } }> }>({ departmentMemberships, groupMemberships, ...user }: T) {
  return { ...user, department: departmentMemberships[0]?.department ?? null, catalogPosition: departmentMemberships[0]?.position ?? null, groups: groupMemberships.map((row) => row.group) };
}
