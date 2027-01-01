import { createHash } from 'node:crypto';
import { parseSessionImport, type SessionImportFile, type SessionImportRow } from './checklist-session-import.js';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { runSerializableWithRetry } from '../departments/public.js';
import { ACTIVE_ASSIGNMENT_CONFLICT_MESSAGE, ChecklistsService } from './checklists.service.js';
import type { ImportChecklistSessionsInput } from './checklists.schemas.js';
import { present } from './checklist-session-view.js';
import type { ChecklistSessionOpening } from './checklist-session-opening.js';
import type { ChecklistSessionReplays } from './checklist-session-replays.js';

/** Checks appointed from a file or repeated from an earlier one. */
export class ChecklistSessionImporting {
  constructor(
    private readonly prisma: PrismaService,
    private readonly opening: ChecklistSessionOpening,
    private readonly replays: ChecklistSessionReplays,
    private readonly checklistsService: ChecklistsService,
    private readonly auditLog: AuditLogService,
  ) {}

  async previewImport(organizationId: string, file: SessionImportFile | undefined, learnerScope: Prisma.UserWhereInput) {
    const rows = await parseSessionImport(file);
    const emails = rows.filter((row) => row.status === 'ready').map((row) => row.email);
    const employees = emails.length ? await this.prisma.user.findMany({
      where: { organizationId, status: 'active', deletedAt: null, AND: [learnerScope], OR: emails.map((email) => ({ email: { equals: email, mode: 'insensitive' as const } })) },
      select: { id: true, firstName: true, lastName: true, email: true },
    }) : [];
    for (const row of rows) {
      if (row.status !== 'ready') continue;
      const matches = employees.filter((employee) => employee.email.toLowerCase() === row.email);
      if (matches.length !== 1) { row.status = 'skipped'; row.reason = 'outside_scope'; }
      else row.employee = matches[0];
    }
    return { ready: rows.filter((row) => row.status === 'ready').length, skipped: rows.filter((row) => row.status === 'skipped').length, rows };
  }

  async importSessions(organizationId: string, file: SessionImportFile | undefined, input: ImportChecklistSessionsInput, actorId: string, learnerScope: Prisma.UserWhereInput) {
    const preview = await this.previewImport(organizationId, file, learnerScope);
    await this.opening.assertValidObserver(this.prisma, input.observerId, organizationId, { checklistId: input.checklistId });
    const checklist = await this.prisma.checklist.findFirst({ where: { id: input.checklistId, organizationId, deletedAt: null }, select: { status: true } });
    if (!checklist) throw new NotFoundException('Checklist not found');
    if (checklist.status !== 'published') throw new BadRequestException('Checklist must be published before assignment');
    const { operationId, ...settings } = input;
    const digest = createHash('sha256').update(file!.buffer).update(JSON.stringify(settings)).digest('hex');
    const scope = `session.import:${actorId}`;
    // Reserve this operation for exactly one file/configuration, before any row can mutate.
    await runSerializableWithRetry(this.prisma, async (tx) => {
      const prior = await tx.checklistIdempotencyKey.upsert({
        where: { organizationId_scope_key: { organizationId, scope, key: operationId } },
        create: { organizationId, scope, key: operationId, responseBody: { digest } }, update: {},
      });
      if ((prior.responseBody as { digest: string }).digest !== digest) throw new ConflictException('session_import.operation_conflict');
    });
    const rowScope = `${scope}:${operationId}`;
    const alreadyNotified = new Set<string>();
    const rows: SessionImportRow[] = [];
    for (const row of preview.rows) {
      if (row.status !== 'ready') { rows.push(row); continue; }
      if (row.employee!.id === input.observerId) { rows.push({ ...row, status: 'skipped', reason: 'self_observer' }); continue; }
      try {
        const sessionId = await runSerializableWithRetry(this.prisma, async (tx) => {
          const employee = await tx.user.findFirst({ where: { id: row.employee!.id, organizationId, deletedAt: null, status: 'active', AND: [learnerScope] }, select: { id: true } });
          if (!employee) throw new NotFoundException('Learner not found');
          const cached = await this.replays.findIdempotentResponse<{ sessionId: string }>(tx, organizationId, rowScope, String(row.row));
          if (cached) return cached.sessionId;
          const instance = await this.checklistsService.assignChecklist(input.checklistId, organizationId, { userId: employee.id }, actorId, tx);
          const session = await this.opening.createSessionInTransaction(tx, { organizationId, instanceId: instance.id, observerId: input.observerId, scheduledAt: input.scheduledAt ? new Date(input.scheduledAt) : null, durationMinutes: input.durationMinutes, timezone: input.timezone, locationCapturePolicy: input.locationCapturePolicy, actorId }, { bulk: true, alreadyNotified });
          await this.replays.recordIdempotentResponse(tx, organizationId, rowScope, String(row.row), { sessionId: session.id });
          return session.id;
        });
        alreadyNotified.add(row.employee!.id); alreadyNotified.add(input.observerId);
        rows.push({ ...row, status: 'created', sessionId });
      } catch (error) {
        if (error instanceof NotFoundException) { rows.push({ row: row.row, email: row.email, status: 'skipped', reason: 'scope_changed' }); continue; }
        const cached = await this.replays.findIdempotentResponse<{ sessionId: string }>(this.prisma, organizationId, rowScope, String(row.row));
        if (cached) { rows.push({ ...row, status: 'created', sessionId: cached.sessionId }); alreadyNotified.add(input.observerId); }
        else if (error instanceof BadRequestException && error.message === ACTIVE_ASSIGNMENT_CONFLICT_MESSAGE) rows.push({ ...row, status: 'skipped', reason: 'active_assignment' });
        else throw error;
      }
    }
    const created = rows.filter((row) => row.status === 'created').length;
    await this.auditLog.record({ organizationId, actorId, action: 'checklist_session.imported', targetType: 'checklist', targetId: input.checklistId, summary: 'Imported employee list for checklist sessions', metadata: { operationId, created, skipped: rows.length - created, total: rows.length } });
    return { created, skipped: rows.length - created, failed: 0, rows, results: rows.filter((row) => row.status === 'created').map((row) => ({ learnerId: row.employee!.id, status: 'created' as const, sessionId: row.sessionId })) };
  }

  /**
   * Repeat (PR 292): a ChecklistSession is a permanent 1:1 overlay over one ChecklistInstance
   * (unique instanceId), so "repeating" a session can never mean a second session on the same
   * instance -- it means a fresh assignment of the same checklist to the same learner, with a new
   * session over that new instance, copying the observer/geolocation/timezone config forward.
   * Only allowed from a terminal session: an active one should be updated in place instead.
   * Named `repeatSession` (not `repeat`) so it can't be mistaken for `String.prototype.repeat`
   * by taint-tracking static analysis over its `sessionId` argument.
   * The new instance+session pair is created in one transaction, so a session-creation failure
   * (e.g. the copied observer no longer holds the instructor role) rolls back the fresh
   * assignment too -- it never leaves an orphaned active assignment that would make every retry
   * fail with "already has an active assignment".
   */
  async repeatSession(sessionId: string, organizationId: string, actorId: string, scope: object) {
    const original = await this.prisma.checklistSession.findFirst({
      where: { id: sessionId, organizationId, deletedAt: null, ...scope },
      select: {
        status: true,
        observerId: true,
        locationCapturePolicy: true,
        durationMinutes: true,
        timezone: true,
        instance: { select: { checklistId: true, userId: true } },
      },
    });
    if (!original) throw new NotFoundException('Checklist session not found');
    if (original.status !== 'completed' && original.status !== 'cancelled') {
      throw new BadRequestException('Only a completed or cancelled session can be repeated');
    }

    const session = await this.prisma.$transaction(async (tx) => {
      const instance = await this.checklistsService.assignChecklist(
        original.instance.checklistId,
        organizationId,
        { userId: original.instance.userId },
        actorId,
        tx,
      );
      return this.opening.createSessionInTransaction(tx, {
        organizationId,
        instanceId: instance.id,
        observerId: original.observerId,
        scheduledAt: null,
        durationMinutes: original.durationMinutes,
        locationCapturePolicy: original.locationCapturePolicy,
        timezone: original.timezone,
        actorId,
      });
    });

    await this.auditLog.record({
      organizationId,
      actorId,
      action: 'checklist_session.repeated',
      targetType: 'checklist_session',
      targetId: session.id,
      summary: 'Repeated checklist session as a new instance/session pair',
      metadata: { originalSessionId: sessionId },
    });

    return present(session);
  }
}
