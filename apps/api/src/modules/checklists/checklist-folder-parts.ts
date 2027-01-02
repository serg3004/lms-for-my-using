import { folderSkipReason } from '../../common/folder-rules.js';
import { folderAccessMode } from './checklist-folder-tree.js';
import type { BulkChecklistFolderInput, UpdateChecklistFolderInput } from './checklists.schemas.js';

/** What deleting a folder removes; shown to the user before they confirm and returned after the deletion. */
export type FolderDeleteImpact = {
  folders: number;
  checklists: number;
  /** Sheets with active assignments: not deleted but turned into drafts and moved to the root. */
  movedToDraft: Array<{ id: string; title: string }>;
};

/** "All employees" and a list of roles exclude each other: choosing "all" empties the roles; `undefined` = unchanged. */
export function nextAccessRoles(input: UpdateChecklistFolderInput, folder: { visibleToStaff: boolean; accessRoles: string[] }) {
  if (input.accessRoles === undefined && input.visibleToStaff !== true) return undefined;
  return (input.visibleToStaff ?? folder.visibleToStaff) ? [] : input.accessRoles ?? folder.accessRoles;
}

type UpdatedFolder = Parameters<typeof folderAccessMode>[0] & { accessRoles: string[] };

export function folderUpdateMetadata(input: UpdateChecklistFolderInput, updated: UpdatedFolder) {
  const accessChanged = input.accessRoles !== undefined || input.visibleToStaff !== undefined;
  return {
    fields: Object.keys(input),
    ...(accessChanged ? { accessMode: folderAccessMode(updated), accessRoles: updated.accessRoles } : {}),
    ...(input.sharedUserIds !== undefined ? { sharedUserCount: input.sharedUserIds.length } : {}),
    ...(input.color !== undefined ? { color: input.color } : {}),
  };
}

export function presentCreator(creator: { id: string; firstName: string; lastName: string; deletedAt: Date | null } | null) {
  return creator && !creator.deletedAt && (creator.firstName.trim() || creator.lastName.trim()) ? { id: creator.id, firstName: creator.firstName, lastName: creator.lastName } : null;
}

export type FolderBulkOutcome = { id: string; result: 'done' } | { id: string; result: 'skipped'; reason: 'not_found' | 'forbidden' | 'name_conflict' | 'too_deep' | 'cycle' | 'already_in_folder' | 'covered_by_parent' };

export type FolderBulkSteps = {
  /** The folder, or a refusal when the actor may not see or change it. */
  managed: (id: string) => { parentId: string | null };
  move: (id: string) => Promise<unknown>;
  remove: (id: string) => Promise<FolderDeleteImpact>;
  subtree: (id: string) => readonly string[];
};

/** Folder by folder; a refusal becomes "skipped" and a folder removed with its parent is not counted twice. */
export async function runFolderBulk(ordered: readonly string[], input: BulkChecklistFolderInput, steps: FolderBulkSteps) {
  const results = new Map<string, FolderBulkOutcome>();
  const deleted = new Set<string>();
  const summary: FolderDeleteImpact = { folders: 0, checklists: 0, movedToDraft: [] };
  const one = async (id: string): Promise<FolderBulkOutcome> => {
    const folder = steps.managed(id);
    if (deleted.has(id)) return { id, result: 'skipped', reason: 'covered_by_parent' };
    if (input.action === 'move') {
      if (folder.parentId === input.parentId) return { id, result: 'skipped', reason: 'already_in_folder' };
      await steps.move(id);
    } else {
      const impact = await steps.remove(id);
      summary.folders += impact.folders;
      summary.checklists += impact.checklists;
      summary.movedToDraft.push(...impact.movedToDraft);
      steps.subtree(id).forEach((descendant) => deleted.add(descendant));
    }
    return { id, result: 'done' };
  };
  for (const id of ordered) {
    try {
      results.set(id, await one(id));
    } catch (error) {
      const reason = folderSkipReason(error);
      if (!reason) throw error;
      results.set(id, { id, result: 'skipped', reason });
    }
  }
  return { results, summary };
}
