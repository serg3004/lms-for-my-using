import { plainText } from '@lms/shared/rich-text';
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { effectiveVoice, loadVoicePolicy, type EffectiveVoice } from '../../common/voice-policy.js';
import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { ChecklistAnswerSetService } from './checklist-answer-set.service.js';
import { visibleFolderIds, type FolderActor } from './checklist-folder-tree.js';
import { assertInputModesAllowed } from './checklist-input-modes.js';
import { checklistWithItemsSelect, staffChecklistSelect, assertFeedbackSettingsConsistent } from './checklist-selects.js';
import { presentOverrides, presentStaffChecklist, SHEET_OVERRIDES_SELECT } from './checklist-settings-overrides.js';
import type { ChecklistSheetAccess } from './checklist-sheet-access.js';
import type { ChecklistModuleSettingsInput, ChecklistListQuery, CreateChecklistInput } from './checklists.schemas.js';

/** Sheets: listing, reading, creating and removal. */
export class ChecklistLibrary {
  constructor(
    private readonly access: ChecklistSheetAccess,
    private readonly prisma: PrismaService,
    private readonly answerSetService: ChecklistAnswerSetService,
    private readonly auditLog: AuditLogService,
  ) {}

  async listChecklists(organizationId: string, status?: ChecklistListQuery['status'], actor?: FolderActor, search?: string) {
    // PR 395: sheets of a folder the actor may not see are left out of the list (assignments, sessions and reports are not affected).
    const folders = actor ? await this.prisma.checklistFolder.findMany({ where: { organizationId, deletedAt: null }, select: { id: true, parentId: true, name: true, createdBy: true, visibleToStaff: true, accessRoles: true, sharedUserIds: true } }) : [];
    const visible = actor ? visibleFolderIds(folders, actor) : null;
    const rows = await this.prisma.checklist.findMany({
      where: {
        organizationId,
        deletedAt: null,
        ...(status ? { status } : {}),
        ...(visible ? { OR: [{ folderId: null }, { folderId: { in: [...visible] } }] } : {}),
      },
      orderBy: { createdAt: 'desc' },
      // PR 393: the list shows who created the sheet; a deleted author reads as null (creator relation is SetNull).
      // PR 408: `assignmentCount` is the number of live assignments of the sheet (assigned, in progress or submitted).
      select: {
        ...staffChecklistSelect,
        creator: { select: { id: true, firstName: true, lastName: true } },
        _count: { select: { instances: { where: { status: { in: ['assigned', 'in_progress', 'submitted'] }, deletedAt: null } } } },
      },
    });
    const byId = new Map(folders.map((folder) => [folder.id, folder]));
    return rows.filter((row) => !search?.trim() || plainText(row.title).toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())).map((row) => {
      const folderPath: Array<{ id: string; name: string }> = [];
      const seen = new Set<string>();
      for (let folder = row.folderId ? byId.get(row.folderId) : undefined; folder && !seen.has(folder.id); folder = folder.parentId ? byId.get(folder.parentId) : undefined) {
        seen.add(folder.id); folderPath.unshift({ id: folder.id, name: folder.name });
      }
      const { _count: counts, ...sheet } = row;
      return { ...presentStaffChecklist(sheet), folderPath, assignmentCount: counts?.instances ?? 0 };
    });
  }

  /**
   * PR 397: who may observe a sheet is an access setting (as for the organization, PR 365): only an administrator
   * changes it. Resending the stored value is not a change, so a form of a non-admin editor may carry it along.
   */
  async changesSheetObservers(checklistId: string, organizationId: string, observers: ChecklistModuleSettingsInput['observers']): Promise<boolean> {
    if (observers === undefined) return false;
    const sheet = await this.prisma.checklist.findFirst({ where: { id: checklistId, organizationId, deletedAt: null }, select: SHEET_OVERRIDES_SELECT });
    if (!sheet) throw new NotFoundException('Checklist not found');
    const current = presentOverrides(sheet).observers;
    if (observers === null || current === null) return observers !== current;
    const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((value) => b.includes(value));
    return observers.eligibility !== current.eligibility || !same(observers.roles, current.roles) || !same(observers.userIds, current.userIds);
  }

  /** PR 397: the sheets that override the organization's feedback visibility (checklist id -> value). */
  async feedbackVisibilityOverrides(organizationId: string) {
    const rows = await this.prisma.checklist.findMany({
      where: { organizationId, feedbackVisibilityOverride: { not: null } },
      select: { id: true, feedbackVisibilityOverride: true },
    });
    return new Map(rows.map((row) => [row.id, row.feedbackVisibilityOverride!] as const));
  }

  async getChecklist(checklistId: string, organizationId: string) {
    const checklist = await this.prisma.checklist.findFirst({
      where: { id: checklistId, organizationId, deletedAt: null },
      select: staffChecklistSelect,
    });

    if (!checklist) {
      throw new NotFoundException('Checklist not found');
    }

    return presentStaffChecklist(checklist);
  }

  async createChecklist(input: CreateChecklistInput, createdBy: string) {
    await this.access.assertCreationFolder(input.folderId, input.organizationId, createdBy);
    assertFeedbackSettingsConsistent(input.feedbackEnabled ?? true, input.feedbackRequired ?? false);
    const { feedbackLayout, appearance, ...rest } = input;
    await assertInputModesAllowed(this.prisma, input.organizationId, input);
    await this.answerSetService.assertLayoutReferences(input.organizationId, feedbackLayout ?? null, null);
    const created = await this.prisma.checklist.create({
      data: { ...rest, ...(feedbackLayout ? { feedbackLayout } : {}), ...(appearance ? { appearance: appearance as unknown as Prisma.InputJsonValue } : {}), createdBy },
      select: checklistWithItemsSelect,
    });

    await this.auditLog.record({
      organizationId: input.organizationId,
      actorId: createdBy,
      action: 'checklist.created',
      targetType: 'checklist',
      targetId: created.id,
      summary: `Created checklist ${created.title}`,
    });

    return created;
  }

  async getInputPolicy(organizationId: string) {
    const { dictationEnabled, voiceNotesEnabled, maxSeconds, perComment } = await loadVoicePolicy(this.prisma, organizationId);
    return { dictationEnabled, voiceNotesEnabled, maxSeconds, perComment };
  }

  /** PR 511: dictation and voice recording as one check's screen should offer them (organization policy combined with the checklist's mode). */
  async getVoiceSettings(instanceId: string, organizationId: string, requesterId: string, isPrivileged: boolean): Promise<EffectiveVoice> {
    const instance = await this.prisma.checklistInstance.findFirst({
      where: { id: instanceId, organizationId, deletedAt: null },
      select: { userId: true, checklist: { select: { dictationMode: true, voiceNotesMode: true } } },
    });
    if (!instance) throw new NotFoundException('Checklist assignment not found');
    if (instance.userId !== requesterId && !isPrivileged) throw new ForbiddenException('You can only view your own checklist assignment');
    return effectiveVoice(await loadVoicePolicy(this.prisma, organizationId), instance.checklist);
  }

  async deleteChecklist(checklistId: string, organizationId: string, actorId: string | null = null) {
    const checklist = await this.prisma.checklist.findFirst({
      where: { id: checklistId, organizationId, deletedAt: null },
      select: { id: true },
    });

    if (!checklist) {
      throw new NotFoundException('Checklist not found');
    }

    const activeInstance = await this.prisma.checklistInstance.findFirst({
      where: { checklistId, status: { in: ['assigned', 'in_progress', 'submitted'] }, deletedAt: null },
      select: { id: true },
    });

    if (activeInstance) {
      throw new BadRequestException('Cannot delete a checklist with an assignment in progress');
    }

    await this.prisma.checklist.update({
      where: { id: checklistId, organizationId },
      data: { deletedAt: new Date() },
    });

    await this.auditLog.record({
      organizationId,
      actorId,
      action: 'checklist.deleted',
      targetType: 'checklist',
      targetId: checklistId,
      summary: 'Deleted checklist',
    });
  }
}
