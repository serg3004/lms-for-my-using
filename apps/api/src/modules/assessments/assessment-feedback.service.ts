import { randomUUID } from 'node:crypto';

import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  assessmentFeedbackSchema, feedbackFormSchema, feedbackTemplateInputSchema,
  type AssessmentFeedback, type FeedbackForm,
} from '@lms/shared/feedback-form';

import { PrismaService } from '../../database/prisma.service.js';

export const OFF: AssessmentFeedback = { enabled: false, title: '', thanks: '', required: false, questions: [] };

/** What a test keeps in `assessments.feedback`; anything unreadable counts as "no form" instead of breaking the test. */
export function readAssessmentFeedback(value: unknown): AssessmentFeedback {
  const parsed = assessmentFeedbackSchema.safeParse(value);
  return parsed.success ? parsed.data : OFF;
}

export function readFeedbackForm(value: unknown): FeedbackForm {
  const parsed = feedbackFormSchema.safeParse(value);
  return parsed.success ? parsed.data : { title: '', thanks: '', required: false, questions: [] };
}

/** A copy of the form with fresh ids, so a template and the test it was applied to never share an id. */
export function cloneFeedbackForm(form: FeedbackForm): FeedbackForm {
  return {
    ...form,
    questions: form.questions.map((question) => question.type === 'choice'
      ? { ...question, id: randomUUID(), options: question.options.map((option) => ({ ...option, id: randomUUID() })) }
      : { ...question, id: randomUUID() }),
  };
}

/**
 * PR 544: the feedback form of a test and the templates of such forms. The form is saved by its own call and does not
 * go through the editor draft: it changes nothing about the questions, the score or the attempts of the test.
 */
@Injectable()
export class AssessmentFeedbackService {
  constructor(private readonly prisma: PrismaService) {}

  async getForm(assessmentId: string, organizationId: string): Promise<AssessmentFeedback & { mode: string }> {
    const assessment = await this.owned(assessmentId, organizationId);
    return { ...readAssessmentFeedback(assessment.feedback), mode: assessment.mode };
  }

  async saveForm(assessmentId: string, organizationId: string, input: unknown): Promise<AssessmentFeedback> {
    const assessment = await this.owned(assessmentId, organizationId);
    // A survey is a form of its own: it has no result to comment on.
    if (assessment.mode === 'survey') throw new BadRequestException('A survey has no feedback form');
    const parsed = assessmentFeedbackSchema.safeParse(input);
    if (!parsed.success) throw new BadRequestException('Invalid feedback form');
    await this.prisma.assessment.update({ where: { id: assessmentId }, data: { feedback: parsed.data as Prisma.InputJsonValue } });
    return parsed.data;
  }

  async listTemplates(organizationId: string) {
    const rows = await this.prisma.assessmentFeedbackTemplate.findMany({
      where: { organizationId, deletedAt: null }, orderBy: [{ name: 'asc' }, { id: 'asc' }], take: 200,
    });
    return rows.map((row) => this.present(row));
  }

  async createTemplate(organizationId: string, userId: string, body: unknown) {
    const input = feedbackTemplateInputSchema.parse(body);
    const row = await this.prisma.assessmentFeedbackTemplate.create({
      data: { organizationId, createdBy: userId, name: input.name, description: input.description, form: input.form as Prisma.InputJsonValue },
    });
    return this.present(row);
  }

  async updateTemplate(id: string, organizationId: string, body: unknown) {
    const input = feedbackTemplateInputSchema.parse(body);
    await this.template(id, organizationId);
    const row = await this.prisma.assessmentFeedbackTemplate.update({
      where: { id }, data: { name: input.name, description: input.description, form: input.form as Prisma.InputJsonValue },
    });
    return this.present(row);
  }

  /** The copy carries fresh question ids, so editing it never touches the original. */
  async copyTemplate(id: string, organizationId: string, userId: string, name: string) {
    const source = await this.template(id, organizationId);
    const row = await this.prisma.assessmentFeedbackTemplate.create({
      data: { organizationId, createdBy: userId, name, description: source.description, form: cloneFeedbackForm(readFeedbackForm(source.form)) as Prisma.InputJsonValue },
    });
    return this.present(row);
  }

  async removeTemplate(id: string, organizationId: string) {
    await this.template(id, organizationId);
    await this.prisma.assessmentFeedbackTemplate.update({ where: { id }, data: { deletedAt: new Date() } });
  }

  private present(row: { id: string; name: string; description: string; form: unknown; createdAt: Date; updatedAt: Date }) {
    return { id: row.id, name: row.name, description: row.description, form: readFeedbackForm(row.form), createdAt: row.createdAt, updatedAt: row.updatedAt };
  }

  private async template(id: string, organizationId: string) {
    const row = await this.prisma.assessmentFeedbackTemplate.findFirst({ where: { id, organizationId, deletedAt: null } });
    if (!row) throw new NotFoundException('Template not found');
    return row;
  }

  private async owned(assessmentId: string, organizationId: string) {
    const assessment = await this.prisma.assessment.findFirst({
      where: { id: assessmentId, organizationId, deletedAt: null }, select: { id: true, mode: true, feedback: true },
    });
    if (!assessment) throw new NotFoundException('Assessment not found');
    return assessment;
  }
}
