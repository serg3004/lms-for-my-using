import { NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { UploadService } from '../upload/public.js';
import { kindAppearance } from './checklist-appearance.js';
import { itemCopyData } from './checklist-item-fields.js';
import type { ChecklistOrgTemplates } from './checklist-org-templates.js';
import { checklistWithItemsSelect, staffChecklistSelect } from './checklist-selects.js';
import { presentStaffChecklist } from './checklist-settings-overrides.js';
import type { ChecklistSheetAccess } from './checklist-sheet-access.js';
import type { ChecklistSheetPhotos } from './checklist-sheet-photos.js';
import { taskSettings } from './checklist-task-settings.js';
import { findTemplate, renderTemplate, templateLocale } from './checklist-templates.js';

const copySourceInclude = {
  itemGroups: { orderBy: { order: 'asc' } },
  items: { where: { deletedAt: null }, orderBy: { order: 'asc' } },
} as const;

type Source = Prisma.ChecklistGetPayload<{ include: typeof copySourceInclude }>;
type Rendered = ReturnType<typeof renderTemplate>;
type NewSheet = { organizationId: string; actorId: string };

/** What the copy takes over: how the sheet looks and is filled in. Assignments and sessions are never copied. */
function copiedColumns(source: Source) {
  return {
    description: source.description,
    scoringMode: source.scoringMode,
    passThreshold: source.passThreshold,
    scaleLevels: source.scaleLevels ?? undefined,
    requiresReview: source.requiresReview,
    contextFields: source.contextFields ?? undefined,
    defaultLocationCapturePolicy: source.defaultLocationCapturePolicy,
    preSessionVisibility: source.preSessionVisibility,
    allowFinishIncomplete: source.allowFinishIncomplete,
    forbidGalleryPhotos: source.forbidGalleryPhotos,
    dictationMode: source.dictationMode,
    voiceNotesMode: source.voiceNotesMode,
    feedbackEnabled: source.feedbackEnabled,
    feedbackRequired: source.feedbackRequired,
    feedbackLayout: source.feedbackLayout ?? undefined,
    // PR 422: the copy keeps the look of each block kind; per-group/criterion overrides refer to ids the copy does not have.
    appearance: kindAppearance(source.appearance) ?? undefined,
    allowSkipAll: source.allowSkipAll,
    showNumbering: source.showNumbering,
    showPointsToLearner: source.showPointsToLearner,
    signatureRequired: source.signatureRequired,
    ...taskSettings(source),
    showSheetPhotos: source.showSheetPhotos,
    allowEditByAll: source.allowEditByAll,
    // PR 395: a copy stays in the folder of the original.
    folderId: source.folderId,
    // PR 397: the copy keeps the module-settings overrides of the original.
    highThresholdOverride: source.highThresholdOverride,
    lowThresholdOverride: source.lowThresholdOverride,
    resultColorLowOverride: source.resultColorLowOverride,
    resultColorMidOverride: source.resultColorMidOverride,
    resultColorHighOverride: source.resultColorHighOverride,
    feedbackVisibilityOverride: source.feedbackVisibilityOverride,
    observerEligibilityOverride: source.observerEligibilityOverride,
    observerRolesOverride: source.observerRolesOverride,
    observerUserIdsOverride: source.observerUserIdsOverride,
  };
}

/** New sheets made from something: another sheet, a built-in template or a template of the organization. */
export class ChecklistCopy {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ChecklistSheetAccess,
    private readonly orgTemplates: ChecklistOrgTemplates,
    private readonly sheets: { uploadService: UploadService; sheetPhotos: ChecklistSheetPhotos; auditLog: AuditLogService },
  ) {}

  async createFromOrgTemplate(templateId: string, organizationId: string, actorId: string, folderId?: string | null) {
    await this.access.assertCreationFolder(folderId, organizationId, actorId);
    const checklistId = await this.orgTemplates.createChecklist(templateId, organizationId, actorId, folderId);
    return presentStaffChecklist(await this.prisma.checklist.findFirstOrThrow({ where: { id: checklistId, organizationId }, select: staffChecklistSelect }));
  }

  /**
   * PR 327: copies a checklist as a new draft -- settings, groups and (non-deleted) criteria, with
   * criteria re-pointed at the copied groups. Assignments, instances and sessions are never copied,
   * and the copy is always a draft so it can't be assigned before someone has looked at it.
   * One transaction: a copy never exists half-built.
   */
  async copyChecklist(checklistId: string, organizationId: string, actorId: string, keepFreeAccess = true) {
    const source = await this.prisma.checklist.findFirst({
      where: { id: checklistId, organizationId, deletedAt: null },
      include: copySourceInclude,
    });
    if (!source) throw new NotFoundException('Checklist not found');

    const copyId = await this.prisma.$transaction((tx) => this.writeCopy(tx, source, { organizationId, actorId }, keepFreeAccess));
    await this.copyCover(source, organizationId, copyId);
    // PR 421: and its own copies of the extra pictures.
    await this.sheets.sheetPhotos.copyAll(checklistId, copyId, organizationId);

    await this.sheets.auditLog.record({
      organizationId,
      actorId,
      action: 'checklist.copied',
      targetType: 'checklist',
      targetId: copyId,
      summary: `Copied checklist ${source.title}`,
      metadata: { sourceChecklistId: checklistId },
    });

    return presentStaffChecklist(await this.prisma.checklist.findFirstOrThrow({ where: { id: copyId, organizationId }, select: staffChecklistSelect }));
  }

  private async writeCopy(tx: Prisma.TransactionClient, source: Source, { organizationId, actorId }: NewSheet, keepFreeAccess: boolean) {
    const created = await tx.checklist.create({
      data: {
        ...copiedColumns(source),
        organizationId,
        title: `${source.title} (копия)`,
        status: 'draft',
        // PR 366: only an administrator's copy of a free checklist stays free.
        accessMode: keepFreeAccess ? source.accessMode : 'assigned',
        createdBy: actorId,
      },
      select: { id: true },
    });

    const groupIds = new Map<string, string>();
    for (const group of source.itemGroups) {
      const createdGroup = await tx.checklistItemGroup.create({
        data: { organizationId, checklistId: created.id, title: group.title, order: group.order },
        select: { id: true },
      });
      groupIds.set(group.id, createdGroup.id);
    }

    for (const item of source.items) {
      await tx.checklistItem.create({
        data: {
          organizationId,
          checklistId: created.id,
          groupId: item.groupId ? groupIds.get(item.groupId) ?? null : null,
          order: item.order,
          ...itemCopyData(item),
        },
      });
    }
    return created.id;
  }

  /** The copy gets its own cover object (best effort: a storage failure must not undo the copy). */
  private async copyCover(source: Source, organizationId: string, copyId: string) {
    if (!source.coverObjectKey || !source.coverMimeType) return;
    try {
      const coverObjectKey = await this.sheets.uploadService.copyChecklistCover(source.coverObjectKey, organizationId, copyId);
      await this.prisma.checklist.update({
        where: { id: copyId },
        data: { coverObjectKey, coverMimeType: source.coverMimeType, coverUpdatedAt: new Date() },
      });
    } catch {
      // the copy simply has no cover
    }
  }

  /**
   * PR 341: creates a draft from a built-in template (checklist-templates.ts). Same shape as a copy:
   * one transaction, always a draft, nothing shared with other checklists afterwards.
   */
  async createFromTemplate(...args: [templateKey: string, locale: string | undefined, organizationId: string, actorId: string, folderId?: string | null]) {
    const [templateKey, locale, organizationId, actorId, folderId] = args;
    await this.access.assertCreationFolder(folderId, organizationId, actorId);
    const template = findTemplate(templateKey);
    if (!template) throw new NotFoundException('Checklist template not found');
    const rendered = renderTemplate(template, locale);

    const checklistId = await this.prisma.$transaction((tx) => this.writeTemplate(tx, rendered, { organizationId, actorId }, folderId));

    await this.sheets.auditLog.record({
      organizationId,
      actorId,
      action: 'checklist.created_from_template',
      targetType: 'checklist',
      targetId: checklistId,
      summary: `Created checklist from template ${template.key}`,
      metadata: { templateKey: template.key, locale: templateLocale(locale) },
    });

    return this.prisma.checklist.findFirstOrThrow({ where: { id: checklistId, organizationId }, select: checklistWithItemsSelect });
  }

  private async writeTemplate(tx: Prisma.TransactionClient, rendered: Rendered, { organizationId, actorId }: NewSheet, folderId?: string | null) {
    const pointsPerItem = rendered.scoringMode === 'sum_points' ? 10 : 0;
    const created = await tx.checklist.create({
      data: {
        organizationId,
        title: rendered.title,
        description: rendered.description,
        status: 'draft',
        scoringMode: rendered.scoringMode,
        passThreshold: rendered.passThreshold,
        scaleLevels: rendered.scaleLevels ?? undefined,
        contextFields: rendered.contextFields,
        createdBy: actorId,
        folderId,
      },
      select: { id: true },
    });
    let order = 0;
    for (const group of rendered.groups) {
      const createdGroup = await tx.checklistItemGroup.create({
        data: { organizationId, checklistId: created.id, title: group.title, order: group.order },
        select: { id: true },
      });
      for (const entry of group.items) {
        await tx.checklistItem.create({
          data: {
            organizationId,
            checklistId: created.id,
            groupId: createdGroup.id,
            order: order++,
            text: entry.text,
            points: pointsPerItem,
            isRequired: true,
            photoRequired: entry.photoRequired,
          },
        });
      }
    }
    return created.id;
  }
}
