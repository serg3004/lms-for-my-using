import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { withResolvedLevelColors } from './checklist-colors.js';
import type { FolderActor } from './checklist-folder-tree.js';
import { defaultScaleDefinition } from './checklist-default-scale.js';
import { keepKnownAnswers, noteData, scaleSelect } from './checklist-scale-fields.js';
import { countUsingChecklists, findUsedScaleIds, withLibraryMetadata } from './checklist-scale-usage.js';
import type { CreateChecklistScaleInput, UpdateChecklistScaleInput } from './checklists.schemas.js';

/**
 * Tenant-scoped, reusable evaluation scale library (PR 293) -- create/edit/archive, plus hard delete
 * only for a scale no checklist item references (a ChecklistItem.scaleId FK must never be able to dangle). Coexists with the existing
 * checklist-level scoringMode='scale'/Checklist.scaleLevels mechanism; this service never touches
 * either (see ADR_CHECKLIST_SESSION_OVERLAY.md and CHECKLIST_WORKPLACE_TRAINING_IMPLEMENTATION_PLAN.md PR 293).
 */
@Injectable()
export class ChecklistScaleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService = new AuditLogService(prisma),
  ) {}

  /**
   * PR 344: the organization's protected "Yes/No" scale, created on first use (idempotent). Two
   * concurrent first calls race on the partial unique index; the loser re-reads the winner's row.
   */
  async ensureDefaultScale(organizationId: string, locale?: string | null) {
    const existing = await this.prisma.checklistScale.findFirst({ where: { organizationId, isDefault: true }, select: { id: true } });
    if (existing) return existing.id;

    const definition = defaultScaleDefinition(locale);
    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const scale = await tx.checklistScale.create({ data: { organizationId, name: definition.name, isDefault: true } });
        await tx.checklistScaleLevel.createMany({
          data: definition.levels.map((level) => ({ organizationId, scaleId: scale.id, ...level })),
        });
        return scale;
      });
      await this.auditLog.record({
        organizationId,
        actorId: null,
        action: 'checklist_scale.default_created',
        targetType: 'checklist_scale',
        targetId: created.id,
        summary: 'Created the default Yes/No evaluation scale',
      });
      return created.id;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const winner = await this.prisma.checklistScale.findFirst({ where: { organizationId, isDefault: true }, select: { id: true } });
        if (winner) return winner.id;
      }
      throw error;
    }
  }

  async list(organizationId: string, locale?: string | null, actor?: FolderActor) {
    await this.ensureDefaultScale(organizationId, locale);
    const scales = await this.prisma.checklistScale.findMany({
      where: { organizationId },
      orderBy: [{ isDefault: 'desc' }, { status: 'asc' }, { name: 'asc' }],
      select: scaleSelect,
    });
    const usedIds = await findUsedScaleIds(
      this.prisma,
      organizationId,
      scales.map((scale) => scale.id),
    );
    return withLibraryMetadata(this.prisma, scales.map((scale) => ({ ...scale, levels: withResolvedLevelColors(scale.levels), inUse: usedIds.has(scale.id) })), organizationId, actor);
  }

  async get(scaleId: string, organizationId: string, actor?: FolderActor) {
    const scale = await this.prisma.checklistScale.findFirst({
      where: { id: scaleId, organizationId },
      select: scaleSelect,
    });
    if (!scale) throw new NotFoundException('Evaluation scale not found');
    const usedIds = await findUsedScaleIds(this.prisma, organizationId, [scale.id]);
    return (await withLibraryMetadata(this.prisma, [{ ...scale, levels: withResolvedLevelColors(scale.levels), inUse: usedIds.has(scale.id) }], organizationId, actor))[0]!;
  }

  async create(organizationId: string, input: CreateChecklistScaleInput, actorId: string) {
    const created = await this.prisma.$transaction(async (tx) => {
      const scale = await tx.checklistScale.create({
        data: { organizationId, name: input.name, createdBy: actorId, ...noteData(input) },
      });
      await tx.checklistScaleLevel.createMany({
        data: input.levels.map((level) => ({ organizationId, scaleId: scale.id, ...level })),
      });
      return scale;
    });

    await this.auditLog.record({
      organizationId,
      actorId,
      action: 'checklist_scale.created',
      targetType: 'checklist_scale',
      targetId: created.id,
      summary: `Created evaluation scale ${created.name}`,
      metadata: { levelCount: input.levels.length },
    });

    return this.get(created.id, organizationId);
  }

  /**
   * Full name/levels replace -- never a partial per-level patch (levels have no identity a caller
   * can address individually). PR 369: a scale used by assigned checklists may be edited. Instances
   * keep their own snapshot of the levels, so started and finished sessions are unchanged; only a
   * session that has not started yet picks up the new levels (see `refreshScaleSnapshot`).
   */
  async update(scaleId: string, organizationId: string, input: UpdateChecklistScaleInput, actorId: string) {
    const scale = await this.prisma.checklistScale.findFirst({
      where: { id: scaleId, organizationId },
      select: { id: true, name: true, status: true, isDefault: true, noteRule: true, noteAnswers: true },
    });
    if (!scale) throw new NotFoundException('Evaluation scale not found');
    this.assertNotDefault(scale);
    if (scale.status === 'archived') {
      throw new BadRequestException('Cannot modify an archived evaluation scale');
    }
    const affectedChecklists = await countUsingChecklists(this.prisma, scaleId, organizationId);

    const updated = await this.prisma.$transaction(async (tx) => {
      if (input.levels) {
        await tx.checklistScaleLevel.deleteMany({ where: { scaleId, organizationId } });
        await tx.checklistScaleLevel.createMany({
          data: input.levels.map((level) => ({ organizationId, scaleId, ...level })),
        });
      }
      // PR 457: an answer that is no longer a level of the scale cannot open the explanation; a rule left without answers is switched off.
      const keptNote = input.noteRule === undefined && input.levels && scale.noteRule === 'on_answers'
        ? keepKnownAnswers(scale.noteAnswers, input.levels.map((level) => level.value))
        : null;
      return tx.checklistScale.update({
        where: { id: scaleId, organizationId },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.noteRule !== undefined ? noteData(input) : {}),
          ...(keptNote ? { noteRule: keptNote.length > 0 ? 'on_answers' : 'off', noteAnswers: keptNote.length > 0 ? keptNote : Prisma.DbNull } : {}),
        },
      });
    });

    await this.auditLog.record({
      organizationId,
      actorId,
      action: 'checklist_scale.updated',
      targetType: 'checklist_scale',
      targetId: scaleId,
      summary: `Updated evaluation scale ${updated.name}`,
      metadata: { fields: Object.keys(input), affectedChecklists },
    });

    return this.get(scaleId, organizationId);
  }

  /**
   * PR 343: "Make a copy" is the way to change a system or archived scale: a new, active, independent scale with the same levels. The copy never inherits the
   * source's usage, so it is editable.
   */
  async copy(scaleId: string, organizationId: string, name: string | undefined, actorId: string) {
    const source = await this.prisma.checklistScale.findFirst({
      where: { id: scaleId, organizationId },
      select: scaleSelect,
    });
    if (!source) throw new NotFoundException('Evaluation scale not found');

    const copyName = (name ?? `${source.name} (copy)`).slice(0, 255);
    const created = await this.prisma.$transaction(async (tx) => {
      const scale = await tx.checklistScale.create({
        data: {
          organizationId, name: copyName, createdBy: actorId, noteRule: source.noteRule,
          noteAnswers: source.noteAnswers === null ? Prisma.DbNull : (source.noteAnswers as Prisma.InputJsonValue), noteRequired: source.noteRequired,
        },
      });
      await tx.checklistScaleLevel.createMany({
        data: source.levels.map((level) => ({
          organizationId,
          scaleId: scale.id,
          value: level.value,
          label: level.label,
          score: level.score,
          color: level.color,
        })),
      });
      return scale;
    });

    await this.auditLog.record({
      organizationId,
      actorId,
      action: 'checklist_scale.copied',
      targetType: 'checklist_scale',
      targetId: created.id,
      summary: `Copied evaluation scale ${source.name}`,
      metadata: { sourceScaleId: scaleId, levelCount: source.levels.length },
    });

    return this.get(created.id, organizationId);
  }

  /**
   * The only lifecycle transition permitted on an already-used scale -- non-destructive (levels
   * are untouched), and always allowed regardless of usage. Idempotent: archiving an
   * already-archived scale is a no-op, not an error.
   */
  async archive(scaleId: string, organizationId: string, actorId: string) {
    const scale = await this.prisma.checklistScale.findFirst({
      where: { id: scaleId, organizationId },
      select: { id: true, name: true, status: true, isDefault: true },
    });
    if (!scale) throw new NotFoundException('Evaluation scale not found');
    this.assertNotDefault(scale);

    if (scale.status !== 'archived') {
      await this.prisma.checklistScale.update({ where: { id: scaleId, organizationId }, data: { status: 'archived' } });

      await this.auditLog.record({
        organizationId,
        actorId,
        action: 'checklist_scale.archived',
        targetType: 'checklist_scale',
        targetId: scaleId,
        summary: `Archived evaluation scale ${scale.name}`,
      });
    }

    return this.get(scaleId, organizationId);
  }

  /**
   * Hard delete -- allowed only while no ChecklistItem (in any checklist, draft or archived)
   * references the scale. Sessions/instances keep their own immutable templateSnapshot, so they
   * cannot dangle; the FK is `onDelete: Restrict` as a second line of defence. A scale that is in
   * use must be archived instead (non-destructive).
   */
  async remove(scaleId: string, organizationId: string, actorId: string) {
    const scale = await this.prisma.checklistScale.findFirst({
      where: { id: scaleId, organizationId },
      select: { id: true, name: true, isDefault: true },
    });
    if (!scale) throw new NotFoundException('Evaluation scale not found');
    this.assertNotDefault(scale);

    const item = await this.prisma.checklistItem.findFirst({
      where: { organizationId, scaleId },
      select: { id: true },
    });
    if (item) {
      throw new ConflictException(
        'Cannot delete an evaluation scale used by checklist criteria -- archive it instead',
      );
    }

    await this.prisma.checklistScale.delete({ where: { id: scaleId, organizationId } });

    await this.auditLog.record({
      organizationId,
      actorId,
      action: 'checklist_scale.deleted',
      targetType: 'checklist_scale',
      targetId: scaleId,
      summary: `Deleted evaluation scale ${scale.name}`,
    });
  }

  /** PR 344: the default scale is read-only for everyone; "Make a copy" is the way to customise it. */
  private assertNotDefault(scale: { isDefault: boolean }) {
    if (scale.isDefault) {
      throw new BadRequestException('The default evaluation scale cannot be changed, archived or deleted -- make a copy instead');
    }
  }
}
