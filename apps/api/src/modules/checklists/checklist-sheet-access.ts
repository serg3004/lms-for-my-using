import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import { visibleFolderIds, type FolderActor } from './checklist-folder-tree.js';

/** Who sees a sheet's media and who may edit the sheet. */
export class ChecklistSheetAccess {
  constructor(
    private readonly prisma: PrismaService,
  ) {}

  private async hiddenFolderIds(organizationId: string, actor: FolderActor) {
    const folders = await this.prisma.checklistFolder.findMany({ where: { organizationId, deletedAt: null }, select: { id: true, parentId: true, createdBy: true, visibleToStaff: true, accessRoles: true, sharedUserIds: true } });
    const visible = visibleFolderIds(folders, actor);
    return folders.filter((folder) => !visible.has(folder.id)).map((folder) => folder.id);
  }

  async assertCreationFolder(folderId: string | null | undefined, organizationId: string, actorId: string) {
    if (!folderId) return;
    const memberships = await this.prisma.membership.findMany({ where: { organizationId, userId: actorId }, select: { role: true } });
    await this.assertCanPlaceInFolder(folderId, organizationId, { id: actorId, roles: memberships.map(({ role }) => role) });
  }

  /** PR 395: the target folder of a move (null = root) must exist in the organization and be visible to the actor. */
  async assertCanPlaceInFolder(folderId: string | null, organizationId: string, actor: FolderActor) {
    if (folderId === null) return;
    const folders = await this.prisma.checklistFolder.findMany({ where: { organizationId, deletedAt: null }, select: { id: true, parentId: true, createdBy: true, visibleToStaff: true, accessRoles: true, sharedUserIds: true } });
    if (!folders.some((folder) => folder.id === folderId) || !visibleFolderIds(folders, actor).has(folderId)) {
      throw new NotFoundException('Folder not found');
    }
  }

  async findVisibleCover(checklistId: string, organizationId: string, userId: string, isPrivileged: boolean) {
    const checklist = await this.prisma.checklist.findFirst({
      where: { id: checklistId, organizationId, deletedAt: null },
      select: { coverObjectKey: true, coverMimeType: true, coverUpdatedAt: true, status: true, accessMode: true },
    });
    if (!checklist?.coverObjectKey) {
      throw new NotFoundException('No cover for this checklist');
    }
    if (!isPrivileged && !(await this.learnerMaySeeSheet(checklist, checklistId, organizationId, userId))) {
      throw new NotFoundException('No cover for this checklist');
    }
    return { ...checklist, coverObjectKey: checklist.coverObjectKey };
  }

  /** A learner sees a sheet's media only for a published free sheet or one assigned to them. */
  private async learnerMaySeeSheet(sheet: { status: string; accessMode: string }, checklistId: string, organizationId: string, userId: string) {
    if (sheet.status === 'published' && sheet.accessMode === 'free') return true;
    if ((await this.prisma.checklistInstance.count({ where: { organizationId, userId, checklistId, deletedAt: null } })) > 0) return true;
    // PR 421: the observer of a session of this sheet conducts it, so the sheet's pictures are theirs to see too.
    return (await this.prisma.checklistSession.count({ where: { organizationId, observerId: userId, deletedAt: null, instance: { checklistId, deletedAt: null } } })) > 0;
  }

  /** PR 421: the same rule for the extra pictures; a hidden sheet is a plain 404. */
  async assertSheetMediaVisible(checklistId: string, organizationId: string, userId: string, isPrivileged: boolean) {
    const sheet = await this.prisma.checklist.findFirst({ where: { id: checklistId, organizationId, deletedAt: null }, select: { status: true, accessMode: true } });
    if (!sheet || (!isPrivileged && !(await this.learnerMaySeeSheet(sheet, checklistId, organizationId, userId)))) {
      throw new NotFoundException('Picture not found');
    }
  }

  /**
   * PR 362в: a checklist is editable by its creator and by admins always, and by every other author role
   * only while `allowEditByAll` is on. Reading and assigning are not affected. The target may be the
   * checklist itself or one of its items or groups.
   */
  async assertCanEdit(
    target: { checklistId: string } | { itemId: string } | { groupId: string },
    organizationId: string,
    actor: { id: string; roles: readonly string[] },
  ) {
    let checklistId: string | undefined;
    if ('checklistId' in target) checklistId = target.checklistId;
    else if ('itemId' in target) {
      checklistId = (await this.prisma.checklistItem.findFirst({ where: { id: target.itemId, organizationId, deletedAt: null }, select: { checklistId: true } }))?.checklistId;
    } else {
      checklistId = (await this.prisma.checklistItemGroup.findFirst({ where: { id: target.groupId, organizationId }, select: { checklistId: true } }))?.checklistId;
    }
    // A missing target is reported by the operation itself (404).
    if (!checklistId) return;
    const checklist = await this.prisma.checklist.findFirst({
      where: { id: checklistId, organizationId, deletedAt: null },
      select: { createdBy: true, allowEditByAll: true },
    });
    if (!checklist) return;
    if (checklist.allowEditByAll || checklist.createdBy === actor.id || actor.roles.includes('admin')) return;
    throw new ForbiddenException('Only the creator or an administrator can edit this checklist');
  }

  /** Switching "everyone may edit" on or off belongs to the creator and admins only. */
  async assertCanChangeEditAccess(checklistId: string, organizationId: string, actor: { id: string; roles: readonly string[] }) {
    const checklist = await this.prisma.checklist.findFirst({ where: { id: checklistId, organizationId, deletedAt: null }, select: { createdBy: true } });
    if (!checklist) return;
    if (checklist.createdBy === actor.id || actor.roles.includes('admin')) return;
    throw new ForbiddenException('Only the creator or an administrator can change who may edit this checklist');
  }
}
