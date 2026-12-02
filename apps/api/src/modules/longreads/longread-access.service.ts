import { ForbiddenException, Injectable, NotFoundException, type OnModuleInit } from '@nestjs/common';
import type { LongreadAssignmentRule, Prisma } from '@prisma/client';

import { visibleFolderIds } from '../../common/folder-access.js';
import { PrismaService } from '../../database/prisma.service.js';
import { BackgroundJobsService } from '../background-jobs/public.js';
import { getSubtreeDepartmentIds } from '../departments/public.js';
import { isManagerTeamScoped, ManagerTeamScope, type TeamScopeActor } from '../manager-team-scope/public.js';
import { assignmentRole, type CatalogSettings, type RuleInput } from './longread-access.schemas.js';
import { LongreadAssignmentsService } from './longread-assignments.service.js';
import { LongreadsService } from './longreads.service.js';

const job = 'longreads.auto-assign';
const published = { deletedAt: null, document: { is: { publishedRevisionId: { not: null } } } } as const;
const live = { deletedAt: null } as const;
const catalogFields = { catalogListed: true, catalogDescription: true, catalogCoverUrl: true, catalogDueDays: true } as const;
const eligible = { ...live, status: { in: ['active', 'invited'] } } satisfies Prisma.UserWhereInput;
const batchSize = 200;
const dueAt = (days: number, now: Date) => new Date(now.getTime() + days * 86_400_000);
type Db = Prisma.TransactionClient;
type RuleTarget = Pick<LongreadAssignmentRule, 'target' | 'targetId'>;

@Injectable()
export class LongreadAccessService implements OnModuleInit {
  private readonly team = new ManagerTeamScope();

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: BackgroundJobsService,
    private readonly assignments: LongreadAssignmentsService,
    private readonly longreads: LongreadsService,
  ) {}

  onModuleInit() {
    this.jobs.registerHandler(job, async () => { await this.applyRules(); });
    this.jobs.registerRecurring(job, {}, {
      schedulerId: 'longread-auto-assign-v1', everyMs: 60_000, attempts: 3, backoffMs: 1000,
    });
  }

  async settings(longreadId: string, actor: TeamScopeActor) {
    const longread = await this.manage(longreadId, actor);
    const { organizationId } = actor;
    const departmentIds = await this.managedDepartments(this.prisma, actor);
    const [rules, departments, groups] = await Promise.all([
      this.prisma.longreadAssignmentRule.findMany({
        where: this.ruleScope(longreadId, actor), orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: { id: true, target: true, targetId: true, dueDays: true, enabled: true },
      }),
      this.prisma.department.findMany({
        where: { organizationId, status: 'active', id: departmentIds ? { in: departmentIds } : undefined },
        select: { id: true, name: true }, orderBy: [{ name: 'asc' }, { id: 'asc' }],
      }),
      this.prisma.group.findMany({
        where: { ...this.team.group(actor), organizationId, ...live, status: 'active' },
        select: { id: true, name: true }, orderBy: [{ name: 'asc' }, { id: 'asc' }],
      }),
    ]);
    return { rules, departments, groups, catalog: actor.roles.includes('admin') ? longread : null };
  }

  async createRule(longreadId: string, actor: TeamScopeActor, input: RuleInput) {
    await this.manage(longreadId, actor);
    return this.prisma.$transaction(async (tx) => {
      const departmentIds = await this.managedDepartments(tx, actor);
      await this.recipientFilter(tx, actor, input, departmentIds);
      return tx.longreadAssignmentRule.create({
        data: { ...input, longreadId, createdBy: actor.id }, select: { id: true },
      });
    });
  }

  async setRuleEnabled(longreadId: string, ruleId: string, actor: TeamScopeActor, enabled: boolean) {
    await this.manage(longreadId, actor);
    const result = await this.prisma.longreadAssignmentRule.updateMany({
      where: { ...this.ruleScope(longreadId, actor), id: ruleId }, data: { enabled },
    });
    if (!result.count) throw new NotFoundException('Assignment rule not found');
    return { enabled };
  }

  async history(longreadId: string, ruleId: string, actor: TeamScopeActor, page: number) {
    await this.manage(longreadId, actor);
    const rule = await this.prisma.longreadAssignmentRule.findFirst({
      where: { ...this.ruleScope(longreadId, actor), id: ruleId }, select: { id: true },
    });
    if (!rule) throw new NotFoundException('Assignment rule not found');
    const departmentIds = await this.managedDepartments(this.prisma, actor);
    const rows = await this.prisma.longreadAssignmentRuleRun.findMany({
      where: { ruleId, user: { ...live, organizationId: actor.organizationId, ...this.userScope(actor, departmentIds) } },
      orderBy: [{ assignedAt: 'desc' }, { userId: 'asc' }], skip: (page - 1) * 50, take: 51,
      select: { assignedAt: true, user: { select: { id: true, firstName: true, lastName: true, email: true } } },
    });
    return {
      hasNext: rows.length > 50,
      items: rows.slice(0, 50).map(({ assignedAt, user }) => ({
        userId: user.id, assignedAt, name: [user.lastName, user.firstName].filter(Boolean).join(' ') || user.email,
      })),
    };
  }

  async updateCatalog(longreadId: string, actor: TeamScopeActor, input: CatalogSettings) {
    if (!actor.roles.includes('admin')) throw new ForbiddenException('Only administrators manage the catalog');
    await this.manage(longreadId, actor);
    const updated = await this.prisma.longread.updateMany({
      where: { id: longreadId, organizationId: actor.organizationId, ...(input.catalogListed ? published : live) },
      data: input,
    });
    if (!updated.count) throw new NotFoundException('Published longread not found');
    return input;
  }

  async catalog(actor: TeamScopeActor) {
    const enabled = await this.prisma.organization.findFirst({
      where: { id: actor.organizationId, longreadEnabled: true }, select: { id: true },
    });
    if (!enabled) return [];
    const folderIds = await this.catalogFolders(this.prisma, actor);
    return this.prisma.longread.findMany({
      where: {
        ...published, organizationId: actor.organizationId, catalogListed: true,
        OR: [{ folderId: null }, { folderId: { in: folderIds } }],
        assignments: { none: { userId: actor.id } },
      },
      orderBy: [{ title: 'asc' }, { id: 'asc' }],
      select: { id: true, title: true, catalogDescription: true, catalogCoverUrl: true, catalogDueDays: true },
    });
  }

  async enroll(longreadId: string, actor: TeamScopeActor) {
    await this.longreads.ensureEnabled(actor.organizationId);
    return this.prisma.$transaction(async (tx) => {
      await this.lockLongread(tx, longreadId, actor.organizationId);
      const longread = await tx.longread.findFirst({
        where: { ...published, id: longreadId, organizationId: actor.organizationId, catalogListed: true },
        select: { id: true, title: true, organizationId: true, folderId: true, catalogDueDays: true },
      });
      if (!longread || (longread.folderId && !(await this.catalogFolders(tx, actor)).includes(longread.folderId))) {
        throw new NotFoundException('Catalog entry not found');
      }
      await this.assignments.addAssignments(tx, longread, [actor.id], dueAt(longread.catalogDueDays, new Date()), 'catalog');
      return { enrolled: true };
    });
  }

  // Reconcile current memberships in bounded batches. This catches imports and transfers as well as individual edits.
  async applyRules() {
    let after: string | undefined;
    while (true) {
      const rules: { id: string; longreadId: string; longread: { organizationId: string } }[] = await this.prisma.longreadAssignmentRule.findMany({
        where: {
          enabled: true, id: after ? { gt: after } : undefined,
          longread: { ...published, organization: { longreadEnabled: true } },
        },
        orderBy: { id: 'asc' }, take: batchSize,
        select: { id: true, longreadId: true, longread: { select: { organizationId: true } } },
      });
      for (const rule of rules) await this.applyRule(rule.id, rule.longreadId, rule.longread.organizationId);
      if (rules.length < batchSize) return;
      after = rules.at(-1)?.id;
    }
  }

  private async applyRule(ruleId: string, longreadId: string, organizationId: string) {
    await this.prisma.$transaction(async (tx) => {
      await this.lockLongread(tx, longreadId, organizationId);
      await tx.$queryRaw`SELECT id FROM longread_assignment_rules WHERE id = ${ruleId}::uuid FOR UPDATE`;
      const rule = await tx.longreadAssignmentRule.findFirst({
        where: { id: ruleId, enabled: true, longread: { ...published, organization: { longreadEnabled: true } } },
        include: {
          longread: { select: { id: true, organizationId: true, title: true } },
          creator: { select: { id: true, organizationId: true, deletedAt: true, status: true, memberships: { where: { organizationId }, select: { role: true } } } },
        },
      });
      const creator = rule?.creator;
      if (!rule || !creator || creator.organizationId !== organizationId || creator.deletedAt || creator.status !== 'active') return;
      const actor = { id: creator.id, organizationId, roles: creator.memberships.map(({ role }) => role) };
      if (!this.canManageRules(actor)) return;
      const departmentIds = await this.managedDepartments(tx, actor);
      let recipients: Prisma.UserWhereInput;
      try {
        recipients = await this.recipientFilter(tx, actor, rule, departmentIds);
      } catch (error) {
        if (error instanceof NotFoundException || error instanceof ForbiddenException) return;
        throw error;
      }
      const users = await tx.user.findMany({
        where: {
          organizationId, ...eligible,
          AND: [recipients, this.userScope(actor, departmentIds)],
          longreadAssignments: { none: { longreadId } },
          longreadReadings: { none: { longreadId, status: 'completed' } },
          longreadRuleRuns: { none: { ruleId } },
        },
        orderBy: { id: 'asc' }, take: batchSize, select: { id: true },
      });
      const assignedAt = new Date();
      const rows = await this.assignments.addAssignments(tx, rule.longread, users.map(({ id }) => id), dueAt(rule.dueDays, assignedAt), 'rule');
      if (rows.length) {
        await tx.longreadAssignmentRuleRun.createMany({ data: rows.map(({ userId }) => ({ ruleId, userId, assignedAt })) });
      }
    });
  }

  private canManageRules(actor: TeamScopeActor) {
    return actor.roles.includes('admin') || actor.roles.includes('manager');
  }

  private async manage(longreadId: string, actor: TeamScopeActor) {
    if (!this.canManageRules(actor)) throw new ForbiddenException('You cannot manage assignment rules');
    await this.longreads.ensureEnabled(actor.organizationId);
    const row = await this.prisma.longread.findFirst({
      where: { ...live, id: longreadId, organizationId: actor.organizationId }, select: catalogFields,
    });
    if (!row) throw new NotFoundException('Longread not found');
    return row;
  }

  private ruleScope(longreadId: string, actor: TeamScopeActor) {
    return { longreadId, createdBy: isManagerTeamScoped(actor) ? actor.id : undefined };
  }

  private async managedDepartments(tx: Db, actor: TeamScopeActor) {
    if (!isManagerTeamScoped(actor)) return null;
    const rows = await tx.$queryRaw<{ id: string }[]>`
      WITH RECURSIVE managed AS (
        SELECT d.id FROM departments d
        JOIN department_managers m ON m.department_id = d.id AND m.organization_id = d.organization_id
        WHERE d.organization_id = ${actor.organizationId}::uuid AND m.user_id = ${actor.id}::uuid
          AND m.type = 'DIRECT' AND m.effective_to IS NULL AND m.effective_from <= CURRENT_TIMESTAMP
          AND d.direct_manager_mode IN ('LOCAL', 'MERGE')
        UNION
        SELECT d.id FROM departments d JOIN managed m ON d.parent_id = m.id
        WHERE d.organization_id = ${actor.organizationId}::uuid AND d.direct_manager_mode IN ('INHERIT', 'MERGE')
      )
      SELECT d.id FROM departments d JOIN managed m ON m.id = d.id WHERE d.status = 'active'
    `;
    return rows.map(({ id }) => id);
  }

  private userScope(actor: TeamScopeActor, departmentIds: string[] | null): Prisma.UserWhereInput {
    if (!departmentIds) return {};
    return { OR: [this.team.user(actor), this.inDepartments(actor.organizationId, departmentIds)] };
  }

  private inDepartments(organizationId: string, departmentIds: string[]): Prisma.UserWhereInput {
    return { departmentMemberships: { some: {
      organizationId, departmentId: { in: departmentIds }, department: { status: 'active' },
      effectiveTo: null, effectiveFrom: { lte: new Date() },
    } } };
  }

  private async recipientFilter(tx: Db, actor: TeamScopeActor, rule: RuleTarget, departmentIds: string[] | null): Promise<Prisma.UserWhereInput> {
    const { organizationId } = actor;
    if (rule.target === 'role') return { memberships: { some: { organizationId, role: assignmentRole.parse(rule.targetId) } } };
    if (rule.target === 'group') {
      const group = await tx.group.findFirst({
        where: { ...this.team.group(actor), id: rule.targetId, organizationId, ...live, status: 'active' }, select: { id: true },
      });
      if (!group) throw new NotFoundException('Assignment target not found');
      return { groupMemberships: { some: { organizationId, groupId: group.id, ...live } } };
    }
    const department = await tx.department.findFirst({
      where: { id: rule.targetId, organizationId, status: 'active' }, select: { id: true },
    });
    if (!department) throw new NotFoundException('Assignment target not found');
    if (departmentIds && !departmentIds.includes(department.id)) throw new ForbiddenException('Department is outside your team');
    const subtree = await getSubtreeDepartmentIds(tx, [department.id], organizationId);
    return this.inDepartments(organizationId, departmentIds ? subtree.filter((id) => departmentIds.includes(id)) : subtree);
  }

  private async catalogFolders(tx: Db, actor: TeamScopeActor) {
    const folders = await tx.libraryFolder.findMany({
      where: { organizationId: actor.organizationId, scope: 'longread', ...live },
      select: { id: true, parentId: true, createdBy: true, visibleToStaff: true, accessRoles: true, sharedUserIds: true },
    });
    return [...visibleFolderIds(folders, actor, { allowLearners: true })];
  }

  private async lockLongread(tx: Db, id: string, organizationId: string) {
    await tx.$queryRaw`SELECT id FROM longreads WHERE id = ${id}::uuid AND organization_id = ${organizationId}::uuid FOR UPDATE`;
  }
}
