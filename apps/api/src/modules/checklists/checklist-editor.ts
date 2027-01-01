import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service.js';
import { parseNoteAnswers } from './checklist-item-note.js';
import type { ChecklistLibrary } from './checklist-library.js';
import type { ChecklistScaleService } from './checklist-scale.service.js';
import type { CreateChecklistItemInput, UpdateChecklistItemInput } from './checklists.schemas.js';

type CurrentItem = Prisma.ChecklistItemGetPayload<{
  select: { id: true; checklistId: true; allowSkip: true; autoSkipUnanswered: true; scaleId: true; noteRule: true; noteAnswers: true };
}>;

const setsNoteRule = (input: UpdateChecklistItemInput) =>
  input.noteRule !== undefined || input.noteAnswers !== undefined || input.noteRequired !== undefined;

/** Criteria of a sheet. */
export class ChecklistEditor {
  constructor(
    private readonly prisma: PrismaService,
    private readonly library: ChecklistLibrary,
    private readonly scaleService: ChecklistScaleService,
  ) {}

  private async assertValidScale(scaleId: string, organizationId: string) {
    const scale = await this.prisma.checklistScale.findFirst({ where: { id: scaleId, organizationId }, select: { id: true } });
    if (!scale) {
      throw new NotFoundException('Evaluation scale not found');
    }
  }

  /** A group can only be assigned to items of the same checklist it belongs to. */
  private async assertValidGroup(groupId: string, checklistId: string, organizationId: string) {
    const group = await this.prisma.checklistItemGroup.findFirst({ where: { id: groupId, checklistId, organizationId }, select: { id: true } });
    if (!group) {
      throw new NotFoundException('Checklist item group not found');
    }
  }

  async listItems(checklistId: string, organizationId: string) {
    await this.library.getChecklist(checklistId, organizationId);

    return this.prisma.checklistItem.findMany({
      where: { checklistId, organizationId, deletedAt: null },
      orderBy: { order: 'asc' },
    });
  }

  async createItem(checklistId: string, organizationId: string, input: CreateChecklistItemInput, locale?: string | null) {
    await this.library.getChecklist(checklistId, organizationId);
    const scaleId = input.scaleId === undefined ? await this.scaleService.ensureDefaultScale(organizationId, locale) : input.scaleId;
    if (scaleId) {
      await this.assertValidScale(scaleId, organizationId);
    }
    if (input.groupId) {
      await this.assertValidGroup(input.groupId, checklistId, organizationId);
    }
    // PR 457: a criterion created without a rule of its own takes the default rule of its scale.
    const inherited = scaleId && input.noteRule === undefined ? await this.scaleNoteDefaults(scaleId, organizationId) : null;
    const noteRule = input.noteRule ?? inherited?.noteRule ?? 'off';
    const noteAnswers = inherited ? inherited.noteAnswers : input.noteAnswers;
    await this.assertValidNoteConfig({ noteRule, noteAnswers }, scaleId ?? null, organizationId);
    const count = await this.prisma.checklistItem.count({ where: { checklistId, deletedAt: null } });

    const rest = { ...input };
    delete rest.noteAnswers;
    return this.prisma.checklistItem.create({
      data: { ...rest, noteRule, noteRequired: inherited ? inherited.noteRequired : input.noteRequired ?? false, ...(noteAnswers ? { noteAnswers } : {}), scaleId, checklistId, organizationId, order: count },
    });
  }

  async updateItem(itemId: string, organizationId: string, input: UpdateChecklistItemInput) {
    const item = await this.prisma.checklistItem.findFirst({
      where: { id: itemId, organizationId, deletedAt: null },
      select: { id: true, checklistId: true, allowSkip: true, autoSkipUnanswered: true, scaleId: true, noteRule: true, noteAnswers: true },
    });

    if (!item) {
      throw new NotFoundException('Checklist item not found');
    }

    const change = await this.withScaleNoteDefaults(item, input, organizationId);
    await this.assertValidItemChange(item, change, organizationId);

    const { noteAnswers, ...rest } = change;
    return this.prisma.checklistItem.update({
      where: { id: itemId, organizationId },
      data: { ...rest, ...(noteAnswers === undefined ? {} : { noteAnswers: noteAnswers === null ? Prisma.DbNull : noteAnswers }) },
    });
  }

  /** PR 457: choosing another scale for a criterion that has no rule of its own (and the request sets none) takes the scale's default rule. */
  private async withScaleNoteDefaults(item: CurrentItem, input: UpdateChecklistItemInput, organizationId: string) {
    if (!input.scaleId || input.scaleId === item.scaleId || item.noteRule !== 'off' || setsNoteRule(input)) return input;
    const inherited = await this.scaleNoteDefaults(input.scaleId, organizationId);
    if (!inherited || inherited.noteRule === 'off') return input;
    return { ...input, noteRule: inherited.noteRule as 'on_answers', noteAnswers: inherited.noteAnswers, noteRequired: inherited.noteRequired };
  }

  private async assertValidItemChange(item: CurrentItem, input: UpdateChecklistItemInput, organizationId: string) {
    await this.assertValidNoteConfig(
      { noteRule: input.noteRule ?? item.noteRule, noteAnswers: input.noteAnswers === undefined ? item.noteAnswers : input.noteAnswers },
      input.scaleId === undefined ? item.scaleId : input.scaleId,
      organizationId,
    );
    if ((input.autoSkipUnanswered ?? item.autoSkipUnanswered) && !(input.allowSkip ?? item.allowSkip)) {
      throw new BadRequestException('autoSkipUnanswered requires allowSkip to also be true');
    }
    if (input.scaleId) await this.assertValidScale(input.scaleId, organizationId);
    if (input.groupId) await this.assertValidGroup(input.groupId, item.checklistId, organizationId);
  }

  /** PR 457: the default explanation rule stored with a scale (answers are level values), or null for an unknown scale. */
  private async scaleNoteDefaults(scaleId: string, organizationId: string) {
    const scale = await this.prisma.checklistScale.findFirst({ where: { id: scaleId, organizationId }, select: { noteRule: true, noteAnswers: true, noteRequired: true } });
    if (!scale || scale.noteRule === 'off') return scale ? { noteRule: 'off', noteAnswers: undefined, noteRequired: false } : null;
    return { noteRule: scale.noteRule, noteAnswers: parseNoteAnswers(scale.noteAnswers), noteRequired: scale.noteRequired };
  }

  /**
   * PR 457: "Apply to all": copies the explanation rule of this criterion to the other criteria of the same checklist that use the
   * same scale (one transaction). Criteria with another scale, deleted ones and started sessions (they keep their own snapshot) are not touched.
   */
  async applyNoteRuleToScale(itemId: string, organizationId: string) {
    const item = await this.prisma.checklistItem.findFirst({
      where: { id: itemId, organizationId, deletedAt: null },
      select: { id: true, checklistId: true, scaleId: true, noteRule: true, noteAnswers: true, noteRequired: true },
    });
    if (!item) throw new NotFoundException('Checklist item not found');
    if (!item.scaleId) throw new BadRequestException('The criterion has no evaluation scale, so there are no criteria to apply the rule to');
    const result = await this.prisma.checklistItem.updateMany({
      where: { organizationId, checklistId: item.checklistId, scaleId: item.scaleId, deletedAt: null, id: { not: item.id } },
      data: { noteRule: item.noteRule, noteAnswers: item.noteAnswers === null ? Prisma.DbNull : (item.noteAnswers as Prisma.InputJsonValue), noteRequired: item.noteRequired },
    });
    return { updated: result.count };
  }

  /** PR 415: "on these answers" needs at least one answer, and a level must exist in the criterion's scale. */
  private async assertValidNoteConfig(config: { noteRule: string; noteAnswers: unknown }, scaleId: string | null, organizationId: string) {
    if (config.noteRule !== 'on_answers') return;
    const answers = parseNoteAnswers(config.noteAnswers);
    if (answers.length === 0) {
      throw new BadRequestException('Choose at least one answer that opens the explanation');
    }
    if (!scaleId) return;
    const levels = await this.prisma.checklistScaleLevel.findMany({ where: { scaleId, organizationId }, select: { value: true } });
    const known = new Set(levels.map((level) => String(level.value)));
    if (answers.some((answer) => answer !== 'unchecked' && !known.has(answer))) {
      throw new BadRequestException('An answer that opens the explanation is not a level of the criterion scale');
    }
  }

  async deleteItem(itemId: string, organizationId: string) {
    const item = await this.prisma.checklistItem.findFirst({
      where: { id: itemId, organizationId, deletedAt: null },
      select: { id: true },
    });

    if (!item) {
      throw new NotFoundException('Checklist item not found');
    }

    await this.prisma.checklistItem.update({ where: { id: itemId, organizationId }, data: { deletedAt: new Date() } });
  }
}
