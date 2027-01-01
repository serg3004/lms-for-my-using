import { BadRequestException, UnprocessableEntityException } from '@nestjs/common';
import type { ChecklistSession, Prisma } from '@prisma/client';

import { firstMissingRequiredFeedback, readFeedbackAnswers } from './checklist-feedback-layout.js';
import { parseContextFields, parseContextValues, sessionFeedbackConfig } from './checklist-session-view.js';
import { assertSessionSigned } from './checklist-signature.js';

type Completing = ChecklistSession & { instance?: { templateSnapshot: Prisma.JsonValue | null } | null };

/** Every required field of the session and of the sheet's feedback section has an answer. */
function assertFilledIn(session: Completing) {
  const fields = parseContextFields(session.contextFieldsSnapshot);
  const values = parseContextValues(session.contextValues);
  const missing = fields.find((field) => field.required && !values[field.id]?.trim());
  if (missing) throw new BadRequestException(`Required context field is missing: ${missing.label}`);
  // PR 368 / 405: a sheet without a configured layout keeps the old rule: strengths and development areas.
  const feedback = sessionFeedbackConfig(session.instance?.templateSnapshot);
  const missingFeedback = firstMissingRequiredFeedback(feedback?.layout ?? null, readFeedbackAnswers(session));
  if (missingFeedback) {
    throw new UnprocessableEntityException(
      missingFeedback.builtin
        ? 'Feedback is required: fill in strengths and development areas before completing the session'
        : `Feedback is required: fill in "${missingFeedback.title}" before completing the session`,
    );
  }
}

/** Stage 27.18: the place and the photo that the organization asks for must exist before the check is completed. */
async function assertPlaceAndPhoto(tx: Prisma.TransactionClient, session: Completing) {
  if (session.locationCapturePolicy === 'required') {
    const captured = await tx.checklistLocationCapture.count({ where: { sessionId: session.id, status: 'captured' } });
    if (captured === 0) {
      throw new UnprocessableEntityException('The place of the check is required: allow the location and try again, or ask an administrator to record it');
    }
  }
  const settings = await tx.checklistWorkplaceSettings.findUnique({ where: { organizationId: session.organizationId }, select: { requireSitePhoto: true } });
  if (settings?.requireSitePhoto) {
    const photos = await tx.checklistItemResult.count({ where: { instanceId: session.instanceId, organizationId: session.organizationId, photoObjectKey: { not: null } } });
    if (photos === 0) throw new UnprocessableEntityException('A photo made on the spot is required: attach at least one photo to the check');
  }
}

/** Stage 27.18, plan 28.11 (9): no sending without the required fields, place, photo or signature; checked before anything is written. */
export async function assertCompletionAllowed(tx: Prisma.TransactionClient, session: Completing) {
  assertFilledIn(session);
  await Promise.all([assertPlaceAndPhoto(tx, session), assertSessionSigned(tx, session.instanceId, session.organizationId)]);
}
