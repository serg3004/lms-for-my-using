import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { isUniqueViolation, presentDefinition, toDefinition } from './user-field-definitions.js';
import { applyFieldTemplate } from './user-field-template.js';
import type { CreateUserFieldInput, UpdateUserFieldInput } from './user-fields.schemas.js';

/** The set of fields of an organization: what the administrator creates and changes, and the ready-made start. */
@Injectable()
export class UserFieldCatalog {
  private readonly seeded = new Set<string>();

  constructor(protected readonly prisma: PrismaService, protected readonly auditLog: AuditLogService) {}

  // ── Definitions (administrator) ────────────────────────────────────────────────

  async listDefinitions(organizationId: string, includeArchived: boolean) {
    await this.ensureSeeded(organizationId);
    const rows = await this.prisma.userFieldDefinition.findMany({
      where: { organizationId, ...(includeArchived ? {} : { archivedAt: null }) },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    });
    const counts = await this.prisma.userFieldValue.groupBy({ by: ['fieldId'], where: { organizationId, fieldId: { in: rows.map((row) => row.id) } }, _count: { _all: true } });
    const countOf = new Map(counts.map((entry) => [entry.fieldId, entry._count._all]));
    return { items: rows.map((row) => presentDefinition(toDefinition(row), countOf.get(row.id) ?? 0)) };
  }

  async getDefinition(organizationId: string, key: string) {
    const row = await this.prisma.userFieldDefinition.findFirst({ where: { organizationId, key } });
    if (!row) throw new NotFoundException('Field not found');
    const valueCount = await this.prisma.userFieldValue.count({ where: { organizationId, fieldId: row.id } });
    return presentDefinition(toDefinition(row), valueCount);
  }

  async createDefinition(organizationId: string, input: CreateUserFieldInput, actorId: string) {
    await this.ensureSeeded(organizationId);
    const last = await this.prisma.userFieldDefinition.aggregate({ where: { organizationId }, _max: { sortOrder: true } });
    try {
      const row = await this.prisma.userFieldDefinition.create({
        data: {
          organizationId, key: input.key, labels: input.labels, type: input.type, required: input.required, isUnique: input.unique, searchable: input.searchable, inFilters: input.inFilters,
          ...(input.options ? { options: input.options } : {}), visibleTo: input.visibleTo, editableBy: input.editableBy, sortOrder: input.sortOrder ?? (last._max.sortOrder ?? 0) + 10,
        },
      });
      await this.auditLog.record({ organizationId, actorId, action: 'user_field.created', targetType: 'user_field', targetId: row.id, summary: `Created user field ${row.key}`, metadata: { key: row.key, type: row.type, required: row.required, unique: row.isUnique } });
      return presentDefinition(toDefinition(row), 0);
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException('A field with this key already exists');
      throw error;
    }
  }

  async updateDefinition(organizationId: string, key: string, input: UpdateUserFieldInput, actorId: string) {
    await this.ensureSeeded(organizationId);
    const row = await this.prisma.userFieldDefinition.findFirst({ where: { organizationId, key } });
    if (!row) throw new NotFoundException('Field not found');
    const current = toDefinition(row);

    if (input.options !== undefined) {
      if (current.type !== 'list') throw new BadRequestException('Only a list field has options');
      const kept = new Set(input.options.map((option) => option.key));
      if ((current.options ?? []).some((option) => !kept.has(option.key))) throw new BadRequestException('An option cannot be removed: archive it instead');
    }
    const unique = input.unique ?? current.isUnique;
    const searchable = input.searchable ?? current.searchable;
    if ((unique || searchable) && !['text', 'number', 'phone'].includes(current.type)) throw new BadRequestException('Unique and searchable fit text, number and phone fields only');
    const visibleTo = input.visibleTo ?? current.visibleTo;
    const editableBy = (input.editableBy ?? current.editableBy).filter((viewer) => visibleTo.includes(viewer));

    const updated = await this.prisma.$transaction(async (tx) => {
      if (unique && !current.isUnique) {
        const duplicates = await tx.userFieldValue.groupBy({ by: ['normalizedValue'], where: { fieldId: row.id }, having: { normalizedValue: { _count: { gt: 1 } } } });
        if (duplicates.length > 0) throw new ConflictException('Some people already share a value of this field, so it cannot be unique yet');
        await tx.$executeRaw`UPDATE "user_field_values" SET "unique_key" = "normalized_value" WHERE "field_id" = ${row.id}::uuid`;
      }
      if (!unique && current.isUnique) await tx.$executeRaw`UPDATE "user_field_values" SET "unique_key" = NULL WHERE "field_id" = ${row.id}::uuid`;
      return tx.userFieldDefinition.update({
        where: { id: row.id },
        data: {
          ...(input.labels ? { labels: input.labels } : {}), ...(input.required === undefined ? {} : { required: input.required }),
          isUnique: unique, searchable, ...(input.inFilters === undefined ? {} : { inFilters: input.inFilters }), ...(input.options ? { options: input.options } : {}), visibleTo, editableBy,
        },
      });
    });
    await this.auditLog.record({ organizationId, actorId, action: 'user_field.updated', targetType: 'user_field', targetId: row.id, summary: `Changed user field ${row.key}`, metadata: { key: row.key, fields: Object.keys(input) } });
    return presentDefinition(toDefinition(updated), await this.prisma.userFieldValue.count({ where: { organizationId, fieldId: row.id } }));
  }

  async setArchived(organizationId: string, key: string, archived: boolean, actorId: string) {
    await this.ensureSeeded(organizationId);
    const row = await this.prisma.userFieldDefinition.findFirst({ where: { organizationId, key } });
    if (!row) throw new NotFoundException('Field not found');
    const valueCount = await this.prisma.userFieldValue.count({ where: { organizationId, fieldId: row.id } });
    if ((row.archivedAt !== null) === archived) return presentDefinition(toDefinition(row), valueCount);
    const updated = await this.prisma.userFieldDefinition.update({ where: { id: row.id }, data: { archivedAt: archived ? new Date() : null } });
    await this.auditLog.record({ organizationId, actorId, action: archived ? 'user_field.archived' : 'user_field.restored', targetType: 'user_field', targetId: row.id, summary: `${archived ? 'Archived' : 'Restored'} user field ${row.key}`, metadata: { key: row.key, valueCount } });
    return presentDefinition(toDefinition(updated), valueCount);
  }

  /** Removes a field that was archived first, with every value of it. The shift text of the user card stays as it is. */
  async deleteDefinition(organizationId: string, key: string, actorId: string) {
    await this.ensureSeeded(organizationId);
    const row = await this.prisma.userFieldDefinition.findFirst({ where: { organizationId, key } });
    if (!row) throw new NotFoundException('Field not found');
    if (!row.archivedAt) throw new ConflictException('Archive the field first: deleting it removes every value');
    const valueCount = await this.prisma.userFieldValue.count({ where: { organizationId, fieldId: row.id } });
    await this.prisma.userFieldDefinition.delete({ where: { id: row.id } });
    await this.auditLog.record({ organizationId, actorId, action: 'user_field.deleted', targetType: 'user_field', targetId: row.id, summary: `Deleted user field ${row.key}`, metadata: { key: row.key, valueCount } });
    return { deleted: true, key: row.key, valueCount };
  }

  async reorder(organizationId: string, keys: string[], actorId: string) {
    await this.ensureSeeded(organizationId);
    const active = await this.prisma.userFieldDefinition.findMany({ where: { organizationId, archivedAt: null }, select: { id: true, key: true } });
    if (active.length !== keys.length || active.some((row) => !keys.includes(row.key))) throw new BadRequestException('Send every active field exactly once');
    await this.prisma.$transaction(keys.map((key, index) => this.prisma.userFieldDefinition.updateMany({ where: { organizationId, key }, data: { sortOrder: (index + 1) * 10 } })));
    await this.auditLog.record({ organizationId, actorId, action: 'user_field.reordered', targetType: 'user_field', targetId: null, summary: 'Reordered user fields', metadata: { keys } });
    return this.listDefinitions(organizationId, false);
  }

  /**
   * The ready-made set (employee number, WhatsApp, hire date, work schedule). Idempotent: a field that exists is left alone.
   * When the work schedule is created, the different `shift` texts of the users become its options and every user keeps their value.
   */
  async applyTemplate(organizationId: string, actorId: string | null) {
    const result = await this.prisma.$transaction((tx) => applyFieldTemplate(tx, organizationId));
    this.seeded.add(organizationId);
    if (actorId && result.created.length > 0) {
      await this.auditLog.record({ organizationId, actorId, action: 'user_field.template_applied', targetType: 'user_field', targetId: null, summary: 'Created the ready-made user fields', metadata: result });
    }
    return result;
  }

  /**
   * The ready-made set is in place from the first use of the fields, without anyone pressing a button. It is only a start:
   * once the flag is set the administrator owns the set, and nothing here ever restores or overwrites a field.
   */
  async ensureSeeded(organizationId: string): Promise<void> {
    if (this.seeded.has(organizationId)) return;
    const organization = await this.prisma.organization.findUnique({ where: { id: organizationId }, select: { userFieldsSeededAt: true } });
    if (organization && !organization.userFieldsSeededAt) {
      try { await this.applyTemplate(organizationId, null); } catch (error) {
        // Two requests seeding at once: the loser meets the unique key, the winner's set is what counts.
        if (!isUniqueViolation(error)) throw error;
      }
    }
    this.seeded.add(organizationId);
  }
}
