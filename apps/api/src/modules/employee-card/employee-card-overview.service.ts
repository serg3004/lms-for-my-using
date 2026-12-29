import { Injectable, NotFoundException } from '@nestjs/common';

import { certificateTitle } from '../../common/longread-certificate.js';
import { PrismaService } from '../../database/prisma.service.js';
import { ManagerTeamScope, type TeamScopeActor } from '../manager-team-scope/public.js';

const historyLimit = 30;
const percent = (done: number, total: number) => (total > 0 ? Math.round((done / total) * 100) : 0);

type OverviewEvent = { kind: 'assigned' | 'completed' | 'certificate' | 'test'; title: string; at: string; score?: number };

type AssignmentRow = { id: string; courseId: string; status: string; dueAt: Date | null; createdAt: Date; updatedAt: Date; course: { title: string } };

/** Newest first: a course assigned, a course completed, a certificate, a finished test. */
function historyOf(
  assignments: AssignmentRow[],
  certificates: Array<{ issuedAt: Date; course: { title: string } }>,
  attempts: Array<{ percentage: number; completedAt: Date | null; assessment: { title: string } }>,
): OverviewEvent[] {
  return [
    ...assignments.map((row): OverviewEvent => ({ kind: 'assigned', title: row.course.title, at: row.createdAt.toISOString() })),
    ...assignments.filter((row) => row.status === 'completed').map((row): OverviewEvent => ({ kind: 'completed', title: row.course.title, at: row.updatedAt.toISOString() })),
    ...certificates.map((row): OverviewEvent => ({ kind: 'certificate', title: row.course.title, at: row.issuedAt.toISOString() })),
    ...attempts.map((row): OverviewEvent => ({ kind: 'test', title: row.assessment.title, at: (row.completedAt as Date).toISOString(), score: Math.round(row.percentage) })),
  ].sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, historyLimit);
}

/**
 * Stage 28.4: the card of a chosen person inside the administrator's shell (the QR flow of the same module is for badges).
 * An administrator sees anyone of the organization; a manager only the people of their own team.
 */
@Injectable()
export class EmployeeCardOverviewService {
  constructor(private readonly prisma: PrismaService, private readonly teamScope: ManagerTeamScope) {}

  async overview(viewer: TeamScopeActor, userId: string) {
    const organizationId = viewer.organizationId;
    const person = await this.prisma.user.findFirst({
      where: { id: userId, organizationId, deletedAt: null, ...(viewer.roles.includes('admin') ? {} : this.teamScope.user(viewer)) },
      select: {
        id: true, firstName: true, lastName: true, middleName: true, email: true, phone: true, position: true, status: true, lastLoginAt: true,
        departmentMemberships: { where: { effectiveTo: null }, orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }], take: 1, select: { department: { select: { name: true } } } },
        memberships: { select: { role: true }, orderBy: { createdAt: 'asc' } },
      },
    });
    if (!person) throw new NotFoundException('User not found');

    const where = { organizationId, userId, deletedAt: null } as const;
    const [assignments, progress, attempts, certificates] = await Promise.all([
      this.prisma.assignment.findMany({ where, orderBy: [{ dueAt: 'asc' }, { id: 'asc' }], take: 200, select: { id: true, courseId: true, status: true, dueAt: true, createdAt: true, updatedAt: true, course: { select: { title: true } } } }),
      this.prisma.progress.findMany({ where: { ...where, lessonId: { not: null }, status: 'completed', lesson: { status: 'published', deletedAt: null } }, select: { courseId: true } }),
      this.prisma.assessmentAttempt.findMany({ where: { ...where, countsTowardResults: true, completedAt: { not: null } }, orderBy: { completedAt: 'desc' }, take: historyLimit, select: { percentage: true, completedAt: true, assessment: { select: { title: true, mode: true } } } }),
      this.prisma.certificate.findMany({ where: { ...where, status: { not: 'revoked' } }, orderBy: { issuedAt: 'desc' }, take: historyLimit, select: { issuedAt: true, course: { select: { title: true } }, longread: { select: { title: true } } } }),
    ]);

    const courses = await this.courseRows(organizationId, assignments, progress);
    const graded = attempts.filter((row) => row.assessment.mode === 'graded');
    const history = historyOf(assignments, certificates.map((row) => ({ issuedAt: row.issuedAt, course: { title: certificateTitle(row) } })), attempts);

    return {
      subject: {
        id: person.id,
        firstName: person.firstName,
        lastName: person.lastName,
        middleName: person.middleName,
        email: person.email.endsWith('.invalid') ? null : person.email,
        phone: person.phone,
        position: person.position,
        status: person.status,
        roles: person.memberships.map((row) => row.role),
        department: person.departmentMemberships[0]?.department.name ?? null,
        lastLoginAt: person.lastLoginAt?.toISOString() ?? null,
      },
      counts: {
        assigned: courses.length,
        completed: courses.filter((row) => row.status === 'done').length,
        overdue: courses.filter((row) => row.status === 'overdue').length,
        averageScore: graded.length > 0 ? Math.round(graded.reduce((sum, row) => sum + row.percentage, 0) / graded.length) : null,
      },
      courses,
      history,
    };
  }

  /** One row per assignment, a cancelled one too (it is part of the history of the person): the status, and the share of published lessons done (a completed assignment counts as 100). */
  private async courseRows(organizationId: string, assignments: AssignmentRow[], progress: Array<{ courseId: string }>) {
    const now = new Date();
    const courseIds = [...new Set(assignments.map((row) => row.courseId))];
    const lessons = await this.prisma.lesson.groupBy({ by: ['courseId'], where: { organizationId, courseId: { in: courseIds }, status: 'published', deletedAt: null }, _count: { _all: true } });
    const totals = new Map(lessons.map((row) => [row.courseId, row._count._all]));
    const doneByCourse = new Map<string, number>();
    for (const row of progress) doneByCourse.set(row.courseId, (doneByCourse.get(row.courseId) ?? 0) + 1);
    return assignments.map((row) => {
      const done = row.status === 'completed';
      const cancelled = row.status === 'cancelled';
      const overdue = !done && !cancelled && row.dueAt !== null && row.dueAt < now;
      return {
        assignmentId: row.id,
        title: row.course.title,
        status: cancelled ? 'cancelled' : done ? 'done' : overdue ? 'overdue' : 'open',
        progress: done ? 100 : percent(doneByCourse.get(row.courseId) ?? 0, totals.get(row.courseId) ?? 0),
        dueAt: row.dueAt?.toISOString() ?? null,
      };
    });
  }
}
