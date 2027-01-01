import { Logger } from '@nestjs/common';

import { ChecklistAnalyticsController } from '../modules/checklists/checklist-analytics.controller.js';
import { ChecklistAnswersController } from '../modules/checklists/checklist-answers.controller.js';
import { ChecklistContentController } from '../modules/checklists/checklist-content.controller.js';
import { ChecklistInstancesController } from '../modules/checklists/checklist-instances.controller.js';
import { ChecklistReferenceController } from '../modules/checklists/checklist-reference.controller.js';
import { ChecklistSessionConductController } from '../modules/checklists/checklist-session-conduct.controller.js';
import { ChecklistSessionsController } from '../modules/checklists/checklist-sessions.controller.js';
import { ChecklistVoiceNotesController } from '../modules/checklists/checklist-voice-notes.controller.js';
import { ChecklistsController } from '../modules/checklists/checklists.controller.js';
import type { ChecklistAnswerSetService } from '../modules/checklists/checklist-answer-set.service.js';
import type { ChecklistReviewAccessService } from '../modules/checklists/checklist-review-access.service.js';
import type { ChecklistScaleService } from '../modules/checklists/checklist-scale.service.js';
import type { ChecklistSessionService } from '../modules/checklists/checklist-session.service.js';
import type { ChecklistWorkplaceSettingsService } from '../modules/checklists/checklist-workplace-settings.service.js';
import type { ChecklistsService } from '../modules/checklists/checklists.service.js';
import type { UploadService } from '../modules/upload/public.js';

/** The controllers of the checklist routes, in the order the module registers them. */
export const checklistControllers = [
  ChecklistAnalyticsController,
  ChecklistsController,
  ChecklistContentController,
  ChecklistReferenceController,
  ChecklistInstancesController,
  ChecklistAnswersController,
  ChecklistVoiceNotesController,
  ChecklistSessionsController,
  ChecklistSessionConductController,
] as const;

export type ChecklistHttp = ChecklistAnalyticsController &
  ChecklistsController &
  ChecklistContentController &
  ChecklistReferenceController &
  ChecklistInstancesController &
  ChecklistAnswersController &
  ChecklistVoiceNotesController &
  ChecklistSessionsController &
  ChecklistSessionConductController;

/** Every handler as written on its prototype, so route metadata stays readable. */
export function checklistRouteMethods(): Record<string, object> {
  const methods: Record<string, object> = {};
  for (const controller of checklistControllers) {
    for (const name of Object.getOwnPropertyNames(controller.prototype)) {
      if (name !== 'constructor') methods[name] = (controller.prototype as unknown as Record<string, object>)[name]!;
    }
  }
  return methods;
}

/** The controller a handler belongs to, for guards that read the class of a request. */
export function checklistControllerOf(handler: keyof ChecklistHttp) {
  const owner = checklistControllers.find((controller) => Object.prototype.hasOwnProperty.call(controller.prototype, handler));
  if (!owner) throw new Error(`No checklist controller has ${String(handler)}`);
  return owner;
}

/** One object with every checklist handler, for tests that call handlers directly. */
export function checklistHttp(
  ...[checklistsService, uploadService, reviewAccess, workplaceSettings, sessions, scales, answerSets]: [
    ChecklistsService, UploadService, ChecklistReviewAccessService, ChecklistWorkplaceSettingsService,
    ChecklistSessionService?, ChecklistScaleService?, ChecklistAnswerSetService?,
  ]
): ChecklistHttp {
  const dependencies = { checklistsService, uploadService, reviewAccess, workplaceSettings, sessions, scales, answerSets };
  return Object.assign(checklistRouteMethods(), dependencies, { logger: new Logger('ChecklistHttp') }) as unknown as ChecklistHttp;
}
