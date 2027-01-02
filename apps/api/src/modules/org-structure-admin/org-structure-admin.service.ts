import { createHash, randomBytes } from 'node:crypto';

import { BadRequestException, ConflictException, ForbiddenException, GoneException, Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service.js';
import { orgImportFailures, orgImportRows } from '../../common/observability/metrics.js';
import { logOrgDiagnostic, orgFailureReason } from '../../common/observability/org-observability.js';
import { MAX_SERIALIZATION_RETRIES, newOperationId, recordOrgStructureEvent, runSerializableWithRetry } from '../departments/public.js';
import { parseCsv, rowsAsObjects } from './csv.js';
import { validateDepartments } from './org-import-department-checks.js';
import { applyDepartments } from './org-import-departments.js';
import { validateMemberships } from './org-import-membership-checks.js';
import { applyMemberships } from './org-import-memberships.js';
import { DEPARTMENT_COLUMNS, MEMBERSHIP_COLUMNS, type Db, type Row } from './org-import-rows.js';
import type { ImportKind, ImportMode } from './org-structure-admin.schemas.js';

const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');

@Injectable()
export class OrgStructureAdminService {
  private readonly logger = new Logger(OrgStructureAdminService.name);

  constructor(private readonly prisma: PrismaService) {}

  async preview(file: Buffer, kind: ImportKind, mode: ImportMode, organizationId: string, actorId: string) {
    let rows: Row[];
    try {
      try { rows = rowsAsObjects(parseCsv(file), kind === 'DEPARTMENTS' ? DEPARTMENT_COLUMNS : MEMBERSHIP_COLUMNS); }
      catch (error) { if (error instanceof TypeError) throw new BadRequestException('CSV must be valid UTF-8'); throw error; }
      const errors = await this.validate(this.prisma, kind, rows, { mode, organizationId });
      if (errors.length) {
        orgImportRows.inc({ kind, stage: 'preview', outcome: 'rejected' }, rows.length);
        orgImportFailures.inc({ kind, stage: 'preview', reason: 'validation' });
        logOrgDiagnostic(this.logger, 'org_import_failed', 'validation', { kind, stage: 'preview' });
        return { valid: false, rowCount: rows.length, errors };
      }

      const token = randomBytes(32).toString('base64url');
      const expiresAt = new Date(Date.now() + 30 * 60_000);
      await this.prisma.orgStructureImportPreview.create({ data: {
        organizationId, actorId, tokenHash: tokenHash(token), kind, mode,
        payload: rows as Prisma.InputJsonValue, rowCount: rows.length, expiresAt,
      }});
      orgImportRows.inc({ kind, stage: 'preview', outcome: 'accepted' }, rows.length);
      return { valid: true, rowCount: rows.length, errors: [], token, expiresAt };
    } catch (error) {
      const reason = orgFailureReason(error);
      orgImportFailures.inc({ kind, stage: 'preview', reason });
      logOrgDiagnostic(this.logger, 'org_import_failed', reason, { kind, stage: 'preview' });
      throw error;
    }
  }

  async commit(token: string, organizationId: string, actorId: string) {
    let diagnosticKind: ImportKind | 'UNKNOWN' = 'UNKNOWN';
    let diagnosticRowCount = 0;
    try {
      // A 10,000-row commit applies rows one at a time inside this transaction (see
      // applyDepartments/applyMemberships) and the plan's own accepted threshold is 20s for that
      // size -- comfortably past Prisma's 5s default interactive-transaction timeout, which a
      // PR 281 benchmark run confirmed aborts a large real commit outright (P2028). Only this
      // bulk, one-shot admin path gets a raised timeout; every other runSerializableWithRetry
      // caller (reparent, membership/manager transfers) keeps the tight default on purpose.
      const result = await runSerializableWithRetry(this.prisma, async (tx) => {
      const preview = await tx.orgStructureImportPreview.findUnique({ where: { tokenHash: tokenHash(token) } });
      if (!preview || preview.organizationId !== organizationId || preview.actorId !== actorId) throw new ForbiddenException('Import token is invalid for this actor or organization');
      diagnosticKind = preview.kind as ImportKind;
      diagnosticRowCount = preview.rowCount;
      if (preview.expiresAt <= new Date()) throw new GoneException('Import token has expired');
      if (preview.consumedAt) throw new ConflictException('Import token has already been used');
      const claimed = await tx.orgStructureImportPreview.updateMany({ where: { id: preview.id, consumedAt: null }, data: { consumedAt: new Date() } });
      if (claimed.count !== 1) throw new ConflictException('Import token has already been used');
      const rows = preview.payload as Row[];
      const errors = await this.validate(tx, preview.kind as ImportKind, rows, { mode: preview.mode as ImportMode, organizationId });
      if (errors.length) throw new ConflictException({ message: 'Import no longer matches current data', errors });
      const operationId = newOperationId();
      const context = { organizationId, actorId, operationId };
      if (preview.kind === 'DEPARTMENTS') await applyDepartments(tx, rows, preview.mode as ImportMode, context);
      else await applyMemberships(tx, rows, preview.mode as ImportMode, context);
      await recordOrgStructureEvent(tx, { organizationId, actorId, entityType: 'org_structure_import', entityId: preview.id,
        eventType: 'org_structure.import_committed', operationId, metadata: { kind: preview.kind, mode: preview.mode, rowCount: rows.length } });
      return { imported: rows.length, kind: preview.kind, mode: preview.mode, operationId };
      }, MAX_SERIALIZATION_RETRIES, { timeout: 60_000, maxWait: 10_000 });
      orgImportRows.inc({ kind: result.kind, stage: 'commit', outcome: 'accepted' }, result.imported);
      return result;
    } catch (error) {
      const reason = orgFailureReason(error);
      if (diagnosticRowCount > 0) orgImportRows.inc({ kind: diagnosticKind, stage: 'commit', outcome: 'rejected' }, diagnosticRowCount);
      orgImportFailures.inc({ kind: diagnosticKind, stage: 'commit', reason });
      logOrgDiagnostic(this.logger, 'org_import_failed', reason, { kind: diagnosticKind, stage: 'commit' });
      throw error;
    }
  }

  async history(organizationId: string, query: { entityType?: string; entityId?: string; page: number; pageSize: number }) {
    const where = { organizationId, ...(query.entityType ? { entityType: query.entityType } : {}), ...(query.entityId ? { entityId: query.entityId } : {}) };
    const [rows, total] = await Promise.all([
      this.prisma.orgStructureEvent.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (query.page - 1) * query.pageSize, take: query.pageSize,
        select: {
          id: true, actorId: true, entityType: true, entityId: true, eventType: true, operationId: true, metadata: true, createdAt: true,
          // Resolved here (not left to the frontend to look up per actorId) so the history table
          // can show a name instead of a raw UUID even once the actor leaves the organization --
          // a null actor (system-driven event) or a deleted user both fall back to "System" client-side.
          actor: { select: { firstName: true, lastName: true } },
        } }),
      this.prisma.orgStructureEvent.count({ where }),
    ]);
    const items = rows.map(({ actor, ...event }) => ({ ...event, actorName: actor ? `${actor.firstName} ${actor.lastName}`.trim() : null }));
    return { items, total, page: query.page, pageSize: query.pageSize };
  }

  /** Section counts for the org-structure tabs: count() only, active rows of this tenant only. */
  async counts(organizationId: string) {
    const [departments, positions, positionCourses, groups, historyEvents] = await Promise.all([
      this.prisma.department.count({ where: { organizationId, status: 'active' } }),
      this.prisma.position.count({ where: { organizationId, status: 'active' } }),
      this.prisma.positionCourse.count({ where: { organizationId, status: 'active' } }),
      this.prisma.group.count({ where: { organizationId, status: 'active', deletedAt: null } }),
      this.prisma.orgStructureEvent.count({ where: { organizationId } }),
    ]);
    return { departments, positions, positionCourses, groups, historyEvents };
  }

  private validate(db: Db, kind: ImportKind, rows: Row[], { mode, organizationId }: { mode: ImportMode; organizationId: string }) {
    return kind === 'DEPARTMENTS' ? validateDepartments(db, rows, mode, organizationId) : validateMemberships(db, rows, mode, organizationId);
  }
}
