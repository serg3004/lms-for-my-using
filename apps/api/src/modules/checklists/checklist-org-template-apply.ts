import { Prisma } from '@prisma/client';

import { kindAppearance } from './checklist-appearance.js';
import type { dropMissingAnswerSets } from './checklist-feedback-layout.js';
import { itemAnswerFields } from './checklist-item-fields.js';
import type { ChecklistTemplatePayload, PayloadItem } from './checklist-org-template-payload.js';
import { overridesToColumns } from './checklist-settings-overrides.js';
import { taskSettings } from './checklist-task-settings.js';

const learnerFlags = (payload: ChecklistTemplatePayload) => ({ showPointsToLearner: payload.showPointsToLearner ?? false, signatureRequired: payload.signatureRequired ?? false, ...taskSettings(payload) });

/** How the sheet is scored and conducted. */
function ruleColumns(payload: ChecklistTemplatePayload) {
  return {
    scoringMode: payload.scoringMode, passThreshold: payload.passThreshold,
    scaleLevels: (payload.scaleLevels as Prisma.InputJsonValue | null) ?? undefined,
    requiresReview: payload.requiresReview,
    contextFields: (payload.contextFields as Prisma.InputJsonValue | null) ?? undefined,
    defaultLocationCapturePolicy: payload.defaultLocationCapturePolicy,
    preSessionVisibility: payload.preSessionVisibility,
    allowFinishIncomplete: payload.allowFinishIncomplete, forbidGalleryPhotos: payload.forbidGalleryPhotos,
    allowSkipAll: payload.allowSkipAll ?? false,
    ...learnerFlags(payload),
  };
}

/** Feedback section, look and the per-sheet settings of the module. */
function presentationColumns(payload: ChecklistTemplatePayload, feedbackLayout: ReturnType<typeof dropMissingAnswerSets> | null) {
  const own = payload.moduleSettings;
  return {
    feedbackEnabled: payload.feedbackEnabled ?? true, feedbackRequired: payload.feedbackRequired ?? false,
    ...(feedbackLayout ? { feedbackLayout: feedbackLayout as unknown as Prisma.InputJsonValue } : {}),
    ...(payload.appearance ? { appearance: kindAppearance(payload.appearance) ?? undefined } : {}),
    showNumbering: payload.showNumbering ?? true,
    showSheetPhotos: payload.showSheetPhotos ?? true,
    ...(own ? overridesToColumns({ thresholds: own.thresholds, resultColors: own.resultColors, feedbackVisibility: own.feedbackVisibility, observers: own.observers }) as Prisma.ChecklistUncheckedCreateInput : {}),
  };
}

function itemColumns(item: PayloadItem) {
  return {
    order: item.order, text: item.text, points: item.points, isRequired: item.isRequired, photoRequired: item.photoRequired,
    weight: item.weight ?? undefined, allowSkip: item.allowSkip, autoSkipUnanswered: item.autoSkipUnanswered,
    description: item.description ?? null, descriptionEnabled: item.descriptionEnabled ?? false, noteRule: item.noteRule ?? 'off',
    noteAnswers: item.noteAnswers == null ? Prisma.DbNull : (item.noteAnswers as Prisma.InputJsonValue), noteRequired: item.noteRequired ?? false, ...itemAnswerFields(item),
  };
}

export type TemplateCopy = {
  organizationId: string;
  actorId: string;
  folderId: string | null | undefined;
  template: { title: string; description: string | null };
  payload: ChecklistTemplatePayload;
  feedbackLayout: ReturnType<typeof dropMissingAnswerSets> | null;
  /** Scales that still exist; a criterion pointing elsewhere gets none. */
  liveScales: ReadonlySet<string>;
};

/** Writes the draft sheet, then its groups, then its criteria; returns the id of the sheet. */
export async function writeChecklistFromTemplate(tx: Prisma.TransactionClient, copy: TemplateCopy) {
  const { organizationId, actorId, folderId, template, payload, liveScales } = copy;
  const created = await tx.checklist.create({
    data: {
      organizationId, title: template.title, description: template.description, status: 'draft',
      ...ruleColumns(payload),
      ...presentationColumns(payload, copy.feedbackLayout),
      createdBy: actorId, folderId,
    },
    select: { id: true },
  });
  const groupIds: string[] = [];
  for (const group of payload.groups) {
    groupIds.push((await tx.checklistItemGroup.create({ data: { organizationId, checklistId: created.id, title: group.title, order: group.order }, select: { id: true } })).id);
  }
  for (const item of payload.items) {
    await tx.checklistItem.create({
      data: {
        organizationId, checklistId: created.id,
        groupId: item.groupIndex === null ? null : groupIds[item.groupIndex] ?? null,
        scaleId: item.scaleId && liveScales.has(item.scaleId) ? item.scaleId : null,
        ...itemColumns(item),
      },
    });
  }
  return created.id;
}
