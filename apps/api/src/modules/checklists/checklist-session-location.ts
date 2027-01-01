import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import type { ChecklistLocationCapturePoint } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import type { ChecklistSessionOpening } from './checklist-session-opening.js';
import type { SubmitChecklistLocationCaptureInput } from './checklists.schemas.js';

function assertMayCapture(session: { locationCapturePolicy: string }, input: SubmitChecklistLocationCaptureInput, isOverride: boolean, actingAsAdmin: boolean) {
  if (isOverride && !actingAsAdmin) throw new NotFoundException('Checklist session not found');
  if (session.locationCapturePolicy === 'off') {
    throw new BadRequestException('Geolocation capture is disabled for this session');
  }
  if (isOverride && !input.overrideReason) {
    throw new BadRequestException('overrideReason is required when submitting a location capture on behalf of the observer');
  }
}

/** The place of a check. */
export class ChecklistSessionLocation {
  constructor(
    private readonly prisma: PrismaService,
    private readonly opening: ChecklistSessionOpening,
    private readonly auditLog: AuditLogService,
  ) {}

  /**
   * Geolocation capture (PR 290): at most one report per (session, capturePoint), so a second
   * submission for the same point is a 409. Capture is an assigned-observer action for every role
   * (PR 352). The one exception is an admin acting for another observer (PR 361): it needs an
   * `overrideReason` and is audited twice -- a `location_override` session event and a
   * `checklist_location.accessed` tenant audit entry.
   */
  async captureLocation(
    ...args: [
      sessionId: string, organizationId: string, capturePoint: ChecklistLocationCapturePoint, input: SubmitChecklistLocationCaptureInput,
      actorId: string, scope: object, actingAsAdmin?: boolean,
    ]
  ) {
    const [sessionId, organizationId, capturePoint, input, actorId, scope, actingAsAdmin = false] = args;
    const session = await this.prisma.checklistSession.findFirst({
      where: { id: sessionId, organizationId, deletedAt: null, ...scope },
      select: { id: true, observerId: true, locationCapturePolicy: true },
    });
    if (!session) throw new NotFoundException('Checklist session not found');
    const isOverride = session.observerId !== actorId;
    assertMayCapture(session, input, isOverride, actingAsAdmin);

    const capture = await this.writeCapture({ organizationId, sessionId, capturePoint, actorId }, input, isOverride);

    if (isOverride) {
      await this.auditLog.record({
        organizationId,
        actorId,
        action: 'checklist_location.accessed',
        targetType: 'checklist_session',
        targetId: sessionId,
        summary: `Submitted a ${capturePoint} location capture on behalf of the assigned observer`,
        metadata: { capturePoint, reason: input.overrideReason },
      });
    }

    return capture;
  }

  /**
   * Privacy-safe projection: only the assigned observer (who submitted the capture) and admin
   * see raw coordinates. Everyone else with read access to the session (manager, learner) sees
   * only that a capture happened, not where.
   *
   * PR 304: an admin reading another observer's exact coordinates is audited the same way the
   * historical write-side overrides were -- `checklist_location.accessed` -- since it is a privacy-
   * sensitive exception to the normal "only the observer sees their own coordinates" rule. Not
   * logged for the observer reading their own captures (the routine, expected case), nor when no
   * returned capture actually carries coordinates (e.g. all `denied`/`unavailable`, or none yet) --
   * there is nothing sensitive to have viewed.
   */
  async listLocationCaptures(sessionId: string, organizationId: string, scope: object, actorId: string, isAdmin: boolean) {
    const session = await this.prisma.checklistSession.findFirst({
      where: { id: sessionId, organizationId, deletedAt: null, ...scope },
      select: { id: true, observerId: true },
    });
    if (!session) throw new NotFoundException('Checklist session not found');

    const isOwnCapture = session.observerId === actorId;
    const canSeeCoordinates = isAdmin || isOwnCapture;
    const captures = await this.prisma.checklistLocationCapture.findMany({
      where: { sessionId, organizationId },
      orderBy: { capturePoint: 'asc' },
    });

    if (!canSeeCoordinates) {
      return captures.map(({ id, organizationId: orgId, sessionId: sid, capturePoint, status, capturedBy, capturedAt }) => ({
        id,
        organizationId: orgId,
        sessionId: sid,
        capturePoint,
        status,
        capturedBy,
        capturedAt,
      }));
    }

    const hasCoordinates = captures.some((capture) => capture.latitude !== null && capture.longitude !== null);
    if (!isOwnCapture && hasCoordinates) {
      await this.auditLog.record({
        organizationId,
        actorId,
        action: 'checklist_location.accessed',
        targetType: 'checklist_session',
        targetId: sessionId,
        summary: "Viewed another observer's exact geolocation coordinates",
        metadata: {},
      });
    }

    return captures;
  }

  private async writeCapture(
    to: { organizationId: string; sessionId: string; capturePoint: ChecklistLocationCapturePoint; actorId: string },
    input: SubmitChecklistLocationCaptureInput,
    isOverride: boolean,
  ) {
    const { organizationId, sessionId, capturePoint, actorId } = to;
    try {
      return await this.prisma.$transaction(async (tx) => {
        // A refused or failed attempt must not block a later successful one (stage 27.18: a required place can be retried).
        if (input.status === 'captured') {
          const earlier = await tx.checklistLocationCapture.findUnique({ where: { sessionId_capturePoint: { sessionId, capturePoint } }, select: { id: true, status: true } });
          if (earlier && earlier.status !== 'captured') await tx.checklistLocationCapture.delete({ where: { id: earlier.id } });
        }
        const created = await tx.checklistLocationCapture.create({
          data: {
            organizationId,
            sessionId,
            capturePoint,
            status: input.status,
            latitude: input.latitude,
            longitude: input.longitude,
            accuracyMeters: input.accuracyMeters,
            capturedBy: actorId,
          },
        });

        if (isOverride) {
          await tx.checklistSessionEvent.create({
            data: {
              organizationId,
              sessionId,
              eventType: 'location_override',
              actorUserId: actorId,
              metadata: { capturePoint, status: input.status, overrideReason: input.overrideReason },
            },
          });
        }

        return created;
      });
    } catch (error) {
      if (this.opening.isUniqueConstraintViolation(error, 'capture_point')) {
        throw new ConflictException(`A ${capturePoint} location capture already exists for this session`);
      }
      throw error;
    }
  }
}
