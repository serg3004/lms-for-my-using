import { certificateTitle } from '../../common/longread-certificate.js';
import type { PrismaService } from '../../database/prisma.service.js';
import { EMPLOYEE_NUMBER_KEY } from '../auth/public.js';
import { datedStatus } from './employee-card.js';

const listLimit = 100;

/** Whose card is read, how much of it the viewer sees, and the moment that decides what is overdue. */
export type CardOwner = { organizationId: string; userId: string; detail: boolean; now: Date };

const rowsOf = ({ organizationId, userId }: CardOwner) => ({ organizationId, userId, deletedAt: null } as const);

/** What the head of the card shows: the overdue and revoked numbers, and the department and number when they are visible. */
export async function cardFigures(prisma: PrismaService, owner: CardOwner, fields: readonly string[]) {
  const { organizationId, userId, now } = owner;
  const where = rowsOf(owner);
  const overdueChecklist = { OR: [{ status: 'expired' as const }, { status: { in: ['assigned', 'in_progress', 'submitted'] as Array<'assigned' | 'in_progress' | 'submitted'> }, dueAt: { lt: now } }] };

  const [overdueCourses, overdueChecklists, revokedCertificates, department, number] = await Promise.all([
    prisma.assignment.count({ where: { ...where, status: 'assigned', dueAt: { lt: now } } }),
    prisma.checklistInstance.count({ where: { ...where, guestName: null, ...overdueChecklist } }),
    prisma.certificate.count({ where: { ...where, status: 'revoked' } }),
    fields.includes('department')
      ? prisma.departmentMembership.findFirst({ where: { organizationId, userId, effectiveTo: null }, orderBy: { isPrimary: 'desc' }, select: { department: { select: { id: true, name: true } } } })
      : null,
    fields.includes('employeeNumber')
      ? prisma.userFieldValue.findFirst({ where: { userId, organizationId, field: { key: EMPLOYEE_NUMBER_KEY, archivedAt: null } }, select: { value: true } })
      : null,
  ]);
  return { overdueCourses, overdueChecklists, revokedCertificates, department, number };
}

async function courses(prisma: PrismaService, owner: CardOwner) {
  const { detail, now } = owner;
  const rows = await prisma.assignment.findMany({ where: { ...rowsOf(owner), status: { not: 'cancelled' } }, orderBy: [{ dueAt: 'asc' }, { id: 'asc' }], take: listLimit, select: { status: true, dueAt: true, course: { select: { title: true } } } });
  return rows.map((row) => ({ title: row.course.title, status: datedStatus(row.status === 'completed', row.dueAt, now), ...(detail && row.dueAt ? { dueAt: row.dueAt.toISOString() } : {}) }));
}

async function certificates(prisma: PrismaService, owner: CardOwner) {
  const rows = await prisma.certificate.findMany({ where: rowsOf(owner), orderBy: [{ issuedAt: 'desc' }, { id: 'asc' }], take: listLimit, select: { status: true, issuedAt: true, course: { select: { title: true } }, longread: { select: { title: true } } } });
  return rows.map((row) => ({ title: certificateTitle(row), status: row.status === 'revoked' ? 'revoked' : row.status === 'expired' ? 'expired' : 'valid', issuedAt: row.issuedAt.toISOString() }));
}

async function checklists(prisma: PrismaService, owner: CardOwner) {
  const { detail, now } = owner;
  const rows = await prisma.checklistInstance.findMany({
    where: { ...rowsOf(owner), guestName: null }, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], take: listLimit,
    select: { status: true, dueAt: true, percentage: true, passed: true, scored: true, checklist: { select: { title: true } } },
  });
  return rows.map((row) => ({
    title: row.checklist.title,
    status: row.status === 'expired' ? 'overdue' : datedStatus(row.status === 'completed', row.dueAt, now),
    ...(detail && row.status === 'completed' ? { passed: row.passed, ...(row.scored ? { percentage: row.percentage } : {}) } : {}),
  }));
}

/** Adds the lists the viewer is allowed to see, one after another. */
export async function addListBlocks(prisma: PrismaService, card: Record<string, unknown>, blocks: readonly string[], owner: CardOwner) {
  if (blocks.includes('courses')) card.courses = await courses(prisma, owner);
  if (blocks.includes('certificates')) card.certificates = await certificates(prisma, owner);
  if (blocks.includes('checklists')) card.checklists = await checklists(prisma, owner);
}
