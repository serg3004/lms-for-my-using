import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

import type { PrismaService } from '../../database/prisma.service.js';
import { UserFieldCatalog } from './user-field-catalog.js';
import { isUniqueViolation, presentDefinition, presentDefinitionFor, toDefinition } from './user-field-definitions.js';
import { optionMatches } from './user-field-template.js';
import {
  canEditField, canSeeField, normalizeFieldValue, optionKeyFromTitle, optionTitle, presentFieldValue, searchTerms,
  WORK_SCHEDULE_KEY, type FieldDefinition, type FieldViewer,
} from './user-field-values.js';
import { throwProblem, validateFieldValues, type FieldChange, type FieldWrite } from './user-field-writes.js';
import type { CustomFieldValues } from './user-fields.schemas.js';

export { analyticsFieldFilter, analyticsFieldPresentation } from './user-field-analytics.js';
export { presentDefinition, presentDefinitionFor } from './user-field-definitions.js';
export { validateFieldValues, type FieldChange, type FieldWrite } from './user-field-writes.js';

type Db = PrismaService | Prisma.TransactionClient;

/** PR 499: definitions and values of the custom user fields of an organization. */
@Injectable()
export class UserFieldsService extends UserFieldCatalog {
  async loadActive(organizationId: string, db: Db = this.prisma): Promise<FieldDefinition[]> {
    await this.ensureSeeded(organizationId);
    const rows = await db.userFieldDefinition.findMany({ where: { organizationId, archivedAt: null }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] });
    return rows.map(toDefinition);
  }

  async definitionsFor(organizationId: string, viewer: FieldViewer) {
    const items = (await this.loadActive(organizationId)).filter((definition) => canSeeField(definition, viewer));
    return { items: items.map((definition) => (viewer === 'admin' ? presentDefinition(definition) : presentDefinitionFor(definition, viewer))) };
  }

  /** `{ key: value }` per user, only for active fields the viewer may see; other fields never appear. */
  async readValues(organizationId: string, userIds: string[], viewer: FieldViewer, db: Db = this.prisma): Promise<Map<string, Record<string, string | number | boolean>>> {
    const result = new Map<string, Record<string, string | number | boolean>>(userIds.map((id) => [id, {}]));
    if (userIds.length === 0) return result;
    const definitions = (await this.loadActive(organizationId, db)).filter((definition) => canSeeField(definition, viewer));
    if (definitions.length === 0) return result;
    const byId = new Map(definitions.map((definition) => [definition.id, definition]));
    const rows = await db.userFieldValue.findMany({ where: { organizationId, userId: { in: userIds }, fieldId: { in: [...byId.keys()] } }, select: { userId: true, fieldId: true, value: true } });
    for (const row of rows) {
      const definition = byId.get(row.fieldId)!;
      result.get(row.userId)![definition.key] = presentFieldValue(definition.type, row.value);
    }
    return result;
  }

  // ── Writing values ──────────────────────────────────────────────────────────────

  /** Required fields the viewer would have to fill make a creation path without fields impossible. */
  async assertNoRequired(organizationId: string, viewer: FieldViewer): Promise<void> {
    const required = (await this.loadActive(organizationId)).filter((definition) => definition.required && canEditField(definition, viewer));
    if (required.length > 0) throw new ConflictException('Required user fields are defined: create users one at a time or import them with the fields');
  }

  /** Values that two people of the same batch would both take in a unique field. */
  duplicateUniqueKeys(batch: ReadonlyArray<ReadonlyArray<FieldWrite>>): Set<string> {
    const seen = new Set<string>();
    const duplicates = new Set<string>();
    for (const writes of batch) {
      for (const write of writes) {
        if (write.clear || !write.definition.isUnique) continue;
        const mark = `${write.definition.id}\u0000${write.normalized}`;
        if (seen.has(mark)) duplicates.add(mark);
        seen.add(mark);
      }
    }
    return duplicates;
  }

  /** The keys of the unique fields whose value another person already holds. */
  async takenUniqueFields(organizationId: string, writes: ReadonlyArray<FieldWrite>, exceptUserId: string | null, db: Db = this.prisma): Promise<string[]> {
    const taken: string[] = [];
    for (const write of writes) {
      if (write.clear || !write.definition.isUnique) continue;
      const other = await db.userFieldValue.findFirst({ where: { organizationId, fieldId: write.definition.id, uniqueKey: write.normalized, ...(exceptUserId ? { userId: { not: exceptUserId } } : {}) }, select: { id: true } });
      if (other) taken.push(write.definition.key);
    }
    return taken;
  }

  /** Writes already validated values; the unique index turns a lost race into a 409. */
  async persist(db: Db, organizationId: string, userId: string, writes: ReadonlyArray<FieldWrite>): Promise<void> {
    for (const write of writes) {
      if (write.clear) {
        await db.userFieldValue.deleteMany({ where: { userId, fieldId: write.definition.id } });
        continue;
      }
      const uniqueKey = write.definition.isUnique ? write.normalized : null;
      try {
        await db.userFieldValue.upsert({
          where: { userId_fieldId: { userId, fieldId: write.definition.id } },
          create: { organizationId, userId, fieldId: write.definition.id, value: write.value, normalizedValue: write.normalized, uniqueKey },
          update: { value: write.value, normalizedValue: write.normalized, uniqueKey },
        });
      } catch (error) {
        if (isUniqueViolation(error)) throw new ConflictException(`The value of "${write.definition.key}" is already used by another person`);
        throw error;
      }
    }
    const schedule = writes.find((write) => write.definition.key === WORK_SCHEDULE_KEY);
    if (schedule) {
      const option = schedule.clear ? null : (schedule.definition.options ?? []).find((item) => item.key === schedule.value);
      await db.user.update({ where: { id: userId }, data: { shift: option ? optionTitle(option) : null } });
    }
  }

  /** Validates and writes the values of one person inside the caller's transaction; throws 400, 403 or 409 and writes nothing then. */
  async applyValues(db: Db, params: { organizationId: string; userId: string; viewer: FieldViewer; input: CustomFieldValues; mode: 'create' | 'update' }): Promise<FieldChange[]> {
    const { organizationId, userId, viewer, input, mode } = params;
    const definitions = await this.loadActive(organizationId, db);
    const currentRows = mode === 'update' ? await db.userFieldValue.findMany({ where: { organizationId, userId }, select: { fieldId: true, value: true } }) : [];
    const current = new Map(currentRows.map((row) => [row.fieldId, row.value]));
    const { writes, problems } = validateFieldValues(definitions, viewer, input, { mode, current });
    if (problems[0]) throwProblem(problems[0]);
    const taken = await this.takenUniqueFields(organizationId, writes, userId, db);
    if (taken.length > 0) throw new ConflictException(`The value of "${taken[0]}" is already used by another person`);
    await this.persist(db, organizationId, userId, writes);
    return writes.map((write) => ({
      key: write.definition.key,
      from: current.has(write.definition.id) ? presentFieldValue(write.definition.type, current.get(write.definition.id)!) : null,
      to: write.clear ? null : presentFieldValue(write.definition.type, write.value),
      unique: write.definition.isUnique,
    }));
  }

  /** The old `shift` text of the user card kept in step with the work schedule field (a synonym for one release). */
  async syncShiftToSchedule(db: Db, organizationId: string, userId: string, shift: string | null | undefined): Promise<void> {
    if (shift === undefined) return;
    await this.ensureSeeded(organizationId);
    const row = await db.userFieldDefinition.findFirst({ where: { organizationId, key: WORK_SCHEDULE_KEY, archivedAt: null, type: 'list' } });
    if (!row) return;
    const definition = toDefinition(row);
    const text = shift?.trim() ?? '';
    if (!text) { await db.userFieldValue.deleteMany({ where: { userId, fieldId: definition.id } }); return; }
    const options = [...(definition.options ?? [])];
    let option = options.find((item) => optionMatches(item, text));
    if (!option) {
      option = { key: optionKeyFromTitle(text, new Set(options.map((item) => item.key))), labels: { ru: text, en: text, kk: text, zh: text } };
      options.push(option);
      await db.userFieldDefinition.update({ where: { id: definition.id }, data: { options } });
    }
    await db.userFieldValue.upsert({
      where: { userId_fieldId: { userId, fieldId: definition.id } },
      create: { organizationId, userId, fieldId: definition.id, value: option.key, normalizedValue: option.key },
      update: { value: option.key, normalizedValue: option.key },
    });
  }

  // ── Search and filters ──────────────────────────────────────────────────────────

  /** A user filter for the search box: values of searchable fields the viewer may see. */
  searchClause(organizationId: string, viewer: FieldViewer, search: string): Prisma.UserWhereInput | null {
    const terms = searchTerms(search);
    if (terms.length === 0) return null;
    return {
      userFieldValues: {
        some: {
          organizationId,
          field: { searchable: true, archivedAt: null, ...(viewer === 'admin' ? {} : { visibleTo: { has: viewer } }) },
          OR: terms.map((term) => ({ normalizedValue: { contains: term } })),
        },
      },
    };
  }

  /** A user filter "field = value"; a field the viewer cannot see is "unknown", as everywhere else. */
  async filterClause(organizationId: string, viewer: FieldViewer, key: string, rawValue: string): Promise<Prisma.UserWhereInput> {
    const definition = (await this.loadActive(organizationId)).find((item) => item.key === key && canSeeField(item, viewer));
    if (!definition) throw new BadRequestException(`Unknown field "${key}"`);
    const result = normalizeFieldValue(definition, rawValue, rawValue);
    if (!result.ok) throw new BadRequestException(`The value of "${key}" is not valid`);
    return { userFieldValues: { some: { organizationId, fieldId: definition.id, normalizedValue: result.normalized } } };
  }
}
