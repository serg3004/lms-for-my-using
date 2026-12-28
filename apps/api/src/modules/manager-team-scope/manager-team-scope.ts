import type { Prisma } from '@prisma/client';

import type { CurrentUser } from '../auth/public.js';

export type TeamScopeActor = Pick<CurrentUser, 'id' | 'organizationId' | 'roles' | 'givenRight'>;

type UserOwnedWhere = { user?: Prisma.UserWhereInput };

export function unrestrictedActor(organizationId: string): TeamScopeActor {
  return { id: '', organizationId, roles: ['admin'] };
}

export function normalizeActor(actor: TeamScopeActor | string): TeamScopeActor {
  return typeof actor === 'string' ? unrestrictedActor(actor) : actor;
}

export function isManagerTeamScoped(actor: TeamScopeActor) {
  return actor.roles.includes('manager') && !actor.roles.includes('admin');
}

export class ManagerTeamScope {
  user(actor: TeamScopeActor): Prisma.UserWhereInput {
    if (!isManagerTeamScoped(actor)) return {};
    return {
      groupMemberships: {
        some: {
          organizationId: actor.organizationId,
          deletedAt: null,
          group: {
            organizationId: actor.organizationId,
            status: 'active',
            deletedAt: null,
            managers: {
              some: {
                managerId: actor.id,
                organizationId: actor.organizationId,
                deletedAt: null,
              },
            },
          },
        },
      },
    };
  }

  group(actor: TeamScopeActor): Prisma.GroupWhereInput {
    if (!isManagerTeamScoped(actor)) return {};
    return {
      organizationId: actor.organizationId,
      status: 'active',
      deletedAt: null,
      managers: {
        some: {
          managerId: actor.id,
          organizationId: actor.organizationId,
          deletedAt: null,
        },
      },
    };
  }

  assignment(actor: TeamScopeActor): Prisma.AssignmentWhereInput {
    if (!isManagerTeamScoped(actor)) return {};
    return { OR: [{ user: this.user(actor) }, { group: this.group(actor) }] };
  }

  userOwnedResource(actor: TeamScopeActor): UserOwnedWhere {
    if (!isManagerTeamScoped(actor)) return {};
    return { user: this.user(actor) };
  }
}
