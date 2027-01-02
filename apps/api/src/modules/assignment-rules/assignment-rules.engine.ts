import type { PrismaService } from '../../database/prisma.service.js';
import { getSubtreeDepartmentIds } from '../departments/public.js';
import { applyPositionCourses } from './position-courses.apply.js';

/** Stage 27.9: what makes a rule fire. `manual` is the button «Применить сейчас»: it ignores the trigger. */
type RuleRunTrigger = 'join' | 'move' | 'manual';

const DAY_MS = 86_400_000;

type RuleCondition = { departmentId: string | null; positionId: string | null; role: string | null };

type PersonFacts = { departmentId: string | null; positionId: string | null; roles: string[] };

async function personFacts(prisma: PrismaService, organizationId: string, userId: string): Promise<PersonFacts | null> {
  const user = await prisma.user.findFirst({
    where: { id: userId, organizationId, deletedAt: null, status: 'active' },
    select: {
      memberships: { where: { organizationId }, select: { role: true } },
      departmentMemberships: { where: { organizationId, isPrimary: true, effectiveTo: null }, select: { departmentId: true, positionId: true }, take: 1 },
    },
  });
  if (!user) return null;
  const placed = user.departmentMemberships[0];
  return { departmentId: placed?.departmentId ?? null, positionId: placed?.positionId ?? null, roles: user.memberships.map((member) => member.role) };
}

function fits(condition: RuleCondition, subtree: string[] | null, person: PersonFacts): boolean {
  if (condition.departmentId && !(subtree && person.departmentId && subtree.includes(person.departmentId))) return false;
  if (condition.positionId && person.positionId !== condition.positionId) return false;
  if (condition.role && !person.roles.includes(condition.role)) return false;
  return true;
}

type Target = { organizationId: string; userId: string };

type GrantingRule = { id: string; dueDays: number; courses: Array<{ courseId: string }> };

/** Assigns the published courses of one rule that the person does not hold yet; returns how many. */
async function grantRuleCourses(prisma: PrismaService, rule: GrantingRule, { organizationId, userId }: Target, now: Date): Promise<number> {
  let assigned = 0;
  for (const { courseId } of rule.courses) {
    const course = await prisma.course.findFirst({ where: { id: courseId, organizationId, deletedAt: null, status: 'published' }, select: { id: true } });
    if (!course) continue;
    const held = await prisma.assignment.findFirst({ where: { organizationId, courseId, userId, deletedAt: null, status: { not: 'cancelled' } }, select: { id: true } });
    if (held) continue;
    const created = await prisma.assignment.create({
      data: { organizationId, courseId, userId, source: 'rule', dueAt: new Date(now.getTime() + rule.dueDays * DAY_MS) },
      select: { id: true },
    });
    await prisma.assignmentRuleGrant.upsert({
      where: { ruleId_userId_courseId: { ruleId: rule.id, userId, courseId } },
      create: { ruleId: rule.id, userId, courseId, assignmentId: created.id },
      update: { assignmentId: created.id },
    });
    assigned += 1;
  }
  return assigned;
}

/** Cancels the unfinished courses of rules with «unassign» that the person no longer fits; returns how many. */
async function withdrawUnfit(prisma: PrismaService, { organizationId, userId }: Target, person: PersonFacts, subtrees: ReadonlyMap<string, string[]>): Promise<number> {
  const grants = await prisma.assignmentRuleGrant.findMany({
    where: { userId, rule: { organizationId, enabled: true, unassign: true }, assignment: { status: 'assigned', deletedAt: null } },
    select: { assignmentId: true, rule: { select: { id: true, departmentId: true, positionId: true, role: true } } },
  });
  let removed = 0;
  for (const grant of grants) {
    const subtree = grant.rule.departmentId ? (subtrees.get(grant.rule.departmentId) ?? (await getSubtreeDepartmentIds(prisma, [grant.rule.departmentId], organizationId))) : null;
    if (fits(grant.rule, subtree, person)) continue;
    await prisma.assignment.update({ where: { id: grant.assignmentId }, data: { status: 'cancelled' } });
    removed += 1;
  }
  return removed;
}

/**
 * Gives one person the courses of every enabled rule they fit, once: a course the person already has (not cancelled)
 * is never assigned again. After a move or a manual run, the unfinished courses of rules with «unassign» that the
 * person no longer fits are cancelled. Returns how many courses were assigned and cancelled.
 */
export async function applyRulesForUser(prisma: PrismaService, organizationId: string, userId: string, trigger: RuleRunTrigger, now = new Date()) {
  const person = await personFacts(prisma, organizationId, userId);
  if (!person) return { assigned: 0, removed: 0 };
  const rules = await prisma.assignmentRule.findMany({
    where: { organizationId, enabled: true },
    select: { id: true, trigger: true, departmentId: true, positionId: true, role: true, dueDays: true, unassign: true, courses: { select: { courseId: true } } },
  });
  if (rules.length === 0) return { assigned: 0, removed: 0 };

  const subtrees = new Map<string, string[]>();
  for (const rule of rules) {
    if (rule.departmentId && !subtrees.has(rule.departmentId)) {
      subtrees.set(rule.departmentId, await getSubtreeDepartmentIds(prisma, [rule.departmentId], organizationId));
    }
  }
  const subtreeOf = (rule: { departmentId: string | null }) => (rule.departmentId ? (subtrees.get(rule.departmentId) ?? null) : null);

  let assigned = 0;
  for (const rule of rules) {
    const applicable = trigger === 'manual' || rule.trigger === 'any' || rule.trigger === trigger;
    if (!applicable || !fits(rule, subtreeOf(rule), person)) continue;
    assigned += await grantRuleCourses(prisma, rule, { organizationId, userId }, now);
  }

  const removed = trigger === 'join' ? 0 : await withdrawUnfit(prisma, { organizationId, userId }, person, subtrees);
  return { assigned, removed };
}

/** Called after a person is added or moved. A failed run must never undo the move, so it only reports nothing. */
export async function applyRulesAfterChange(prisma: PrismaService, organizationId: string, userId: string, trigger: 'join' | 'move'): Promise<void> {
  try {
    await applyPositionCourses(prisma, organizationId, userId);
  } catch {
    // «Применить к сотрудникам» on the position still catches up by hand.
  }
  try {
    const result = await applyRulesForUser(prisma, organizationId, userId, trigger);
    if (result.assigned > 0 || result.removed > 0) {
      await prisma.assignmentRuleRun.create({ data: { organizationId, trigger, userId, assigned: result.assigned, removed: result.removed } });
    }
  } catch {
    // The button «Применить сейчас» still catches up by hand.
  }
}
