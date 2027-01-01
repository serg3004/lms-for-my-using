import { ConflictException, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

import type { PrismaService } from '../../database/prisma.service.js';
import type { AuditLogService } from '../audit-log/public.js';
import { kindAppearance } from './checklist-appearance.js';
import { collectAnswerSetIds, dropMissingAnswerSets, parseFeedbackLayout } from './checklist-feedback-layout.js';
import { writeChecklistFromTemplate } from './checklist-org-template-apply.js';
import type { ChecklistTemplatePayload } from './checklist-org-template-payload.js';
import { presentOverrides } from './checklist-settings-overrides.js';
import { itemAnswerFields } from './checklist-item-fields.js';
import { taskSettings } from './checklist-task-settings.js';


export const MAX_ORG_TEMPLATES = 100;

const summarySelect = { id: true, title: true, description: true, groupCount: true, itemCount: true, createdAt: true, updatedAt: true } as const;

/** PR 367: templates of the organization. Only an administrator changes them; everyone who builds sheets can start from one. */
export class ChecklistOrgTemplates {
  constructor(private readonly prisma: PrismaService, private readonly auditLog: AuditLogService) {}

  async list(organizationId: string) {
    return this.prisma.checklistTemplate.findMany({ where: { organizationId, deletedAt: null }, orderBy: { title: 'asc' }, select: summarySelect });
  }

  /** Saves a frozen copy of an existing checklist. */
  async create(organizationId: string, input: { sourceChecklistId: string; title?: string; description?: string | null }, actorId: string) {
    const source = await this.prisma.checklist.findFirst({
      where: { id: input.sourceChecklistId, organizationId, deletedAt: null },
      include: { itemGroups: { orderBy: { order: 'asc' } }, items: { where: { deletedAt: null }, orderBy: { order: 'asc' } } },
    });
    if (!source) throw new NotFoundException('Checklist not found');
    if ((await this.prisma.checklistTemplate.count({ where: { organizationId, deletedAt: null } })) >= MAX_ORG_TEMPLATES) {
      throw new ConflictException(`At most ${MAX_ORG_TEMPLATES} templates per organization`);
    }
    const groupIndex = new Map(source.itemGroups.map((group, index) => [group.id, index]));
    const payload: ChecklistTemplatePayload = {
      scoringMode: source.scoringMode,
      passThreshold: source.passThreshold,
      scaleLevels: (source.scaleLevels as Prisma.JsonValue | null) ?? null,
      requiresReview: source.requiresReview,
      contextFields: (source.contextFields as Prisma.JsonValue | null) ?? null,
      defaultLocationCapturePolicy: source.defaultLocationCapturePolicy,
      preSessionVisibility: source.preSessionVisibility,
      allowFinishIncomplete: source.allowFinishIncomplete,
      forbidGalleryPhotos: source.forbidGalleryPhotos,
      feedbackEnabled: source.feedbackEnabled,
      feedbackRequired: source.feedbackRequired,
      feedbackLayout: (source.feedbackLayout as Prisma.JsonValue | null) ?? null,
      allowSkipAll: source.allowSkipAll,
      appearance: kindAppearance(source.appearance) as Prisma.JsonValue | null,
      showNumbering: source.showNumbering,
      showPointsToLearner: source.showPointsToLearner, signatureRequired: source.signatureRequired, ...taskSettings(source),
      showSheetPhotos: source.showSheetPhotos,
      moduleSettings: presentOverrides(source),
      groups: source.itemGroups.map((group) => ({ title: group.title, order: group.order })),
      items: source.items.map((item) => ({
        groupIndex: item.groupId ? groupIndex.get(item.groupId) ?? null : null, order: item.order, text: item.text, points: item.points,
        isRequired: item.isRequired, photoRequired: item.photoRequired, weight: item.weight, allowSkip: item.allowSkip,
        autoSkipUnanswered: item.autoSkipUnanswered, scaleId: item.scaleId,
        description: item.description, descriptionEnabled: item.descriptionEnabled, noteRule: item.noteRule,
        noteAnswers: (item.noteAnswers as Prisma.JsonValue | null) ?? null, noteRequired: item.noteRequired, ...itemAnswerFields(item),
      })),
    };
    const created = await this.prisma.checklistTemplate.create({
      data: {
        organizationId,
        title: input.title ?? source.title,
        description: input.description === undefined ? source.description : input.description,
        payload: payload as unknown as Prisma.InputJsonValue,
        groupCount: payload.groups.length,
        itemCount: payload.items.length,
        createdBy: actorId,
      },
      select: summarySelect,
    });
    await this.auditLog.record({
      organizationId, actorId, action: 'checklist_template.created', targetType: 'checklist_template', targetId: created.id,
      summary: `Saved checklist ${source.title} as a template`, metadata: { sourceChecklistId: source.id },
    });
    return created;
  }

  async update(templateId: string, organizationId: string, input: { title?: string; description?: string | null }, actorId: string) {
    const updated = await this.prisma.checklistTemplate.updateMany({
      where: { id: templateId, organizationId, deletedAt: null },
      data: { ...(input.title !== undefined ? { title: input.title } : {}), ...(input.description !== undefined ? { description: input.description } : {}) },
    });
    if (updated.count === 0) throw new NotFoundException('Checklist template not found');
    await this.auditLog.record({
      organizationId, actorId, action: 'checklist_template.updated', targetType: 'checklist_template', targetId: templateId,
      summary: 'Updated a checklist template', metadata: { fields: Object.keys(input) },
    });
    return this.prisma.checklistTemplate.findFirstOrThrow({ where: { id: templateId, organizationId }, select: summarySelect });
  }

  async remove(templateId: string, organizationId: string, actorId: string) {
    const removed = await this.prisma.checklistTemplate.updateMany({ where: { id: templateId, organizationId, deletedAt: null }, data: { deletedAt: new Date() } });
    if (removed.count === 0) throw new NotFoundException('Checklist template not found');
    await this.auditLog.record({
      organizationId, actorId, action: 'checklist_template.deleted', targetType: 'checklist_template', targetId: templateId,
      summary: 'Deleted a checklist template', metadata: {},
    });
  }

  /** A new draft from the template: one transaction, nothing shared with the template afterwards. */
  async createChecklist(templateId: string, organizationId: string, actorId: string, folderId?: string | null) {
    const template = await this.prisma.checklistTemplate.findFirst({ where: { id: templateId, organizationId, deletedAt: null } });
    if (!template) throw new NotFoundException('Checklist template not found');
    const payload = template.payload as unknown as ChecklistTemplatePayload;
    const liveScales = await this.liveScaleIds(organizationId, payload);
    const feedbackLayout = await this.liveFeedbackLayout(organizationId, payload);
    const checklistId = await this.prisma.$transaction((tx) => writeChecklistFromTemplate(tx, { organizationId, actorId, folderId, template, payload, feedbackLayout, liveScales }));
    await this.auditLog.record({
      organizationId, actorId, action: 'checklist.created_from_org_template', targetType: 'checklist', targetId: checklistId,
      summary: `Created checklist from template ${template.title}`, metadata: { templateId },
    });
    return checklistId;
  }

  /** A scale deleted since the template was saved simply drops off the criterion. */
  private async liveScaleIds(organizationId: string, payload: ChecklistTemplatePayload) {
    const ids = payload.items.map((item) => item.scaleId).filter((id): id is string => !!id);
    if (!ids.length) return new Set<string>();
    const scales = await this.prisma.checklistScale.findMany({ where: { organizationId, id: { in: ids } }, select: { id: true } });
    return new Set(scales.map((scale) => scale.id));
  }

  /** PR 405: answer sets deleted since the template was saved drop their choice fields. */
  private async liveFeedbackLayout(organizationId: string, payload: ChecklistTemplatePayload) {
    const saved = parseFeedbackLayout(payload.feedbackLayout);
    if (!saved) return null;
    const ids = collectAnswerSetIds(saved);
    const sets = ids.length ? await this.prisma.checklistAnswerSet.findMany({ where: { organizationId, id: { in: ids } }, select: { id: true } }) : [];
    return dropMissingAnswerSets(saved, new Set(sets.map((set) => set.id)));
  }
}
