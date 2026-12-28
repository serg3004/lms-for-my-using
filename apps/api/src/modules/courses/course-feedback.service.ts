import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service.js';
import type { CurrentUser } from '../auth/public.js';
import { CourseAccessPolicy } from '../course-access/public.js';
import type { CourseRatingInput } from './course-feedback.schemas.js';

type Person = Pick<CurrentUser, 'id' | 'organizationId' | 'roles'>;

/** The authors of courses: they read every question and mark, and answer. An instructor only for their own courses. */
const isAuthor = (user: Person) => user.roles.includes('admin') || user.roles.includes('instructor');

const LIST_LIMIT = 200;
const fullName = (person: { lastName: string; firstName: string; middleName: string | null }) => [person.lastName, person.firstName, person.middleName].filter(Boolean).join(' ');
const personSelect = { firstName: true, lastName: true, middleName: true } as const;

/**
 * Stage 28.10: what learners say about a course: a mark of 1-5 stars with a comment, and questions about a lesson that the
 * course's author answers. A learner sees the average, their own mark and their own questions; the author sees all of them.
 */
@Injectable()
export class CourseFeedbackService {
  constructor(private readonly prisma: PrismaService, private readonly access: CourseAccessPolicy) {}

  async rating(courseId: string, user: Person) {
    await this.course(courseId, user);
    const where = { courseId, organizationId: user.organizationId };
    const [summary, mine, started] = await Promise.all([
      this.prisma.courseRating.aggregate({ where, _avg: { score: true }, _count: { _all: true } }),
      this.prisma.courseRating.findUnique({ where: { courseId_userId: { courseId, userId: user.id } }, select: { score: true, comment: true } }),
      this.started(courseId, user),
    ]);
    const average = summary._avg.score === null ? null : Math.round(summary._avg.score * 10) / 10;
    return { average, count: summary._count._all, mine, canRate: started };
  }

  async rate(courseId: string, user: Person, input: CourseRatingInput) {
    await this.course(courseId, user);
    if (!(await this.started(courseId, user))) throw new ForbiddenException('Start the course before rating it');
    const data = { score: input.score, comment: input.comment || null };
    await this.prisma.courseRating.upsert({
      where: { courseId_userId: { courseId, userId: user.id } },
      create: { organizationId: user.organizationId, courseId, userId: user.id, ...data },
      update: data,
    });
    return this.rating(courseId, user);
  }

  /** The marks and the questions of a course, for its author. */
  async overview(courseId: string, user: Person) {
    await this.course(courseId, user);
    if (!isAuthor(user)) throw new NotFoundException('Course not found');
    const where = { courseId, organizationId: user.organizationId };
    const [summary, ratings, questions] = await Promise.all([
      this.prisma.courseRating.aggregate({ where, _avg: { score: true }, _count: { _all: true } }),
      this.prisma.courseRating.findMany({ where, orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }], take: LIST_LIMIT, select: { id: true, score: true, comment: true, updatedAt: true, user: { select: personSelect } } }),
      this.prisma.lessonQuestion.findMany({
        where: { ...where, lesson: { deletedAt: null } },
        // Unanswered first, the oldest of them on top.
        orderBy: [{ answeredAt: { sort: 'asc', nulls: 'first' } }, { createdAt: 'asc' }, { id: 'asc' }], take: LIST_LIMIT,
        select: { id: true, question: true, answer: true, createdAt: true, answeredAt: true, lesson: { select: { title: true } }, user: { select: personSelect } },
      }),
    ]);
    return {
      average: summary._avg.score === null ? null : Math.round(summary._avg.score * 10) / 10,
      count: summary._count._all,
      ratings: ratings.map(({ user: author, ...row }) => ({ ...row, name: fullName(author) })),
      questions: questions.map(({ user: author, lesson, ...row }) => ({ ...row, lesson: lesson.title, name: fullName(author) })),
    };
  }

  async questions(lessonId: string, user: Person) {
    const lesson = await this.lesson(lessonId, user);
    const items = await this.prisma.lessonQuestion.findMany({
      where: { lessonId: lesson.id, organizationId: user.organizationId, userId: user.id },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: LIST_LIMIT,
      select: { id: true, question: true, answer: true, createdAt: true, answeredAt: true },
    });
    return { items };
  }

  async ask(lessonId: string, user: Person, question: string) {
    const lesson = await this.lesson(lessonId, user);
    const created = await this.prisma.lessonQuestion.create({
      data: { organizationId: user.organizationId, courseId: lesson.courseId, lessonId: lesson.id, userId: user.id, question },
      select: { id: true, question: true, answer: true, createdAt: true, answeredAt: true },
    });
    await this.tellAuthors(lesson, user);
    return created;
  }

  async answer(questionId: string, user: Person, answer: string) {
    const question = await this.prisma.lessonQuestion.findFirst({
      where: { id: questionId, organizationId: user.organizationId },
      select: { id: true, courseId: true, lessonId: true, userId: true, lesson: { select: { title: true } } },
    });
    if (!question || !isAuthor(user)) throw new NotFoundException('Question not found');
    await this.course(question.courseId, user);
    await this.prisma.lessonQuestion.update({ where: { id: question.id }, data: { answer, answeredById: user.id, answeredAt: new Date() } });
    await this.prisma.notification.create({
      data: { organizationId: user.organizationId, userId: question.userId, type: 'lesson_answer', link: `/learn/lessons/${question.lessonId}`, data: { lessonTitle: question.lesson.title } },
    });
    return { answered: true };
  }

  private async course(courseId: string, user: Person) {
    const course = await this.prisma.course.findFirst({
      where: { id: courseId, organizationId: user.organizationId, deletedAt: null, ...(isAuthor(user) ? {} : { status: { not: 'draft' as const } }) },
      select: { id: true },
    });
    if (!course) throw new NotFoundException('Course not found');
    await this.access.assertCourseAccess(courseId, user);
  }

  private async lesson(lessonId: string, user: Person) {
    const lesson = await this.prisma.lesson.findFirst({
      where: { id: lessonId, organizationId: user.organizationId, deletedAt: null, ...(isAuthor(user) ? {} : { status: 'published' as const }) },
      select: { id: true, courseId: true, title: true, course: { select: { title: true } } },
    });
    if (!lesson) throw new NotFoundException('Lesson not found');
    await this.course(lesson.courseId, user);
    return lesson;
  }

  private async started(courseId: string, user: Person) {
    return (await this.prisma.progress.count({ where: { courseId, userId: user.id, organizationId: user.organizationId, deletedAt: null } })) > 0;
  }

  /** The instructors of the course learn of a question; a course without one tells the administrators. */
  private async tellAuthors(lesson: { courseId: string; title: string; course: { title: string } }, asking: Person) {
    const instructors = await this.prisma.courseInstructor.findMany({
      where: { courseId: lesson.courseId, organizationId: asking.organizationId, deletedAt: null, instructor: { status: 'active', deletedAt: null } },
      select: { instructorId: true },
    });
    const ids = instructors.map((row) => row.instructorId);
    const toInstructors = ids.length > 0;
    const recipients = toInstructors ? ids : (await this.prisma.user.findMany({
      where: { organizationId: asking.organizationId, status: 'active', deletedAt: null, memberships: { some: { organizationId: asking.organizationId, role: 'admin' } } },
      select: { id: true },
    })).map((admin) => admin.id);
    const author = await this.prisma.user.findUnique({ where: { id: asking.id }, select: personSelect });
    const link = toInstructors ? `/instructor/courses/${lesson.courseId}/edit` : `/admin/courses/${lesson.courseId}`;
    const data = { lessonTitle: lesson.title, courseTitle: lesson.course.title, learnerName: author ? fullName(author) : '' };
    const others = recipients.filter((id) => id !== asking.id);
    if (others.length === 0) return;
    await this.prisma.notification.createMany({ data: others.map((userId) => ({ organizationId: asking.organizationId, userId, type: 'lesson_question', link, data })) });
  }
}
