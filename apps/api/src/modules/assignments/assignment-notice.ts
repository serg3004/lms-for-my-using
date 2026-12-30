import { Logger } from '@nestjs/common';

import { loadCustomTexts, ownNotice } from '../../common/custom-texts.js';
import { isMailConfigured, sendMail } from '../../common/mail/mailer.js';
import type { PrismaService } from '../../database/prisma.service.js';
import { getSubtreeDepartmentIds } from '../departments/public.js';
import { allowsNotice, noticeMatrices } from '../notifications/public.js';

type MessageLocale = 'ru' | 'en' | 'kk' | 'zh';
type NewAssignment = { id: string; organizationId: string; userId: string | null; groupId: string | null; departmentId: string | null; includeDescendants?: boolean; course: { title: string } };

const logger = new Logger('AssignmentNotice');

const texts: Record<MessageLocale, { subject: string; body: (p: { firstName: string; course: string; link: string }) => string }> = {
  ru: { subject: 'Вам назначен курс', body: ({ firstName, course, link }) => `Здравствуйте, ${firstName}!\n\nВам назначен курс «${course}».\n${link}` },
  en: { subject: 'A course has been assigned to you', body: ({ firstName, course, link }) => `Hello, ${firstName}!\n\nThe course "${course}" has been assigned to you.\n${link}` },
  kk: { subject: 'Сізге курс тағайындалды', body: ({ firstName, course, link }) => `Сәлеметсіз бе, ${firstName}!\n\nСізге «${course}» курсы тағайындалды.\n${link}` },
  zh: { subject: '您有一门新课程', body: ({ firstName, course, link }) => `${firstName}，您好！\n\n您被指派了课程“${course}”。\n${link}` },
};

function messageLocale(locale: string | null): MessageLocale {
  const code = (locale ?? '').toLowerCase().slice(0, 2);
  return code === 'en' || code === 'kk' || code === 'zh' ? code : 'ru';
}

/** The people an assignment is for: its learner, the members of its group, or the current people of its department and, when asked, of the departments under it. */
export async function recipientFilter(prisma: PrismaService, assignment: Pick<NewAssignment, 'organizationId' | 'userId' | 'groupId' | 'departmentId' | 'includeDescendants'>) {
  const organizationId = assignment.organizationId;
  if (assignment.userId) return { id: assignment.userId };
  if (assignment.groupId) return { groupMemberships: { some: { organizationId, groupId: assignment.groupId, deletedAt: null } } };
  const departmentId = assignment.departmentId ?? '';
  const departmentIds = assignment.includeDescendants && departmentId ? await getSubtreeDepartmentIds(prisma, [departmentId], organizationId) : [departmentId];
  return { departmentMemberships: { some: { organizationId, departmentId: { in: departmentIds }, effectiveTo: null } } };
}

/**
 * Stage 28.5: «Уведомить учеников»: an in-app notification (always) and an e-mail (best effort, only when mail is
 * configured and the person has not switched e-mail off) to the people of a new assignment.
 */
export async function announceAssignment(prisma: PrismaService, assignment: NewAssignment): Promise<void> {
  const people = await prisma.user.findMany({
    where: { organizationId: assignment.organizationId, deletedAt: null, status: 'active', ...(await recipientFilter(prisma, assignment)) },
    select: { id: true, email: true, firstName: true, locale: true },
  });
  if (people.length === 0) return;
  const path = `/learn/assignments/${assignment.id}`;
  await prisma.notification.createMany({
    data: people.map((person) => ({ organizationId: assignment.organizationId, userId: person.id, type: 'assignment_new', data: { assignmentId: assignment.id, courseTitle: assignment.course.title }, link: path })),
  });
  if (!isMailConfigured()) return;
  const link = `${(process.env['FRONTEND_URL'] ?? '').replace(/\/+$/, '')}${path}`;
  const matrices = await noticeMatrices(prisma, assignment.organizationId, people.map((person) => person.id));
  const custom = await loadCustomTexts(prisma, assignment.organizationId);
  for (const person of people) {
    const matrix = matrices.get(person.id);
    if (matrix && !allowsNotice(matrix, 'mail', 'assignment_new')) continue;
    const text = texts[messageLocale(person.locale)];
    // The organization's own wording of «a course is assigned» replaces the standard letter.
    const own = ownNotice(custom, 'assignment_new', person.locale, { courseTitle: assignment.course.title });
    const body = own.body ? `${own.body}\n${link}` : text.body({ firstName: person.firstName, course: assignment.course.title, link });
    try {
      await sendMail({ to: person.email, subject: own.title ?? text.subject, text: body });
    } catch {
      logger.warn('Assignment e-mail was not delivered; the in-app notice is saved');
    }
  }
}
