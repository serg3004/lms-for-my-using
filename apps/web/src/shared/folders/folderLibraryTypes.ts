import type { FolderColor } from '@lms/shared/constants/folder-colors';

import type { DialogFolder, FolderShareUser } from './FolderDialogs.js';
import type { folderDrag } from './folderDrag.js';

/** An item of a library list that lives in a folder. */
export type Selectable = { id: string; folderId?: string | null };
/** What the library needs to know about a folder, whichever API it comes from. */
export type LibraryFolderLike = DialogFolder & { color?: FolderColor; childFolderCount: number };

export type LibraryRow<Item, Folder> = { kind: 'folder'; item: Folder } | { kind: 'item'; item: Item };
export type BulkKind = 'folder' | 'item';
export type BulkOperation = { action: 'move'; parentId: string | null } | { action: 'delete' };
type BulkResult = {
  done: number;
  skipped: number;
  results: ({ id: string; result: 'done' } | { id: string; result: 'skipped'; reason: string })[];
};
export type BulkReport = { done: number; skipped: number; details: { key: string; text: string }[] };
type FolderImpact = { folders: number; movedToRoot: { id: string; title: string }[] };
type FolderSaveInput = {
  name: string; color: FolderColor; parentId?: string | null; visibleToStaff?: boolean; accessRoles?: string[]; sharedUserIds?: string[];
};

/** What the section's list of folders has to say to the shared table: its API, its texts and its rules. */
export type FolderLibraryAdapter<Item extends Selectable, Folder extends LibraryFolderLike> = {
  /** Start of the row key of an item (`item:` or `assessment:`); folders are always `folder:`. */
  itemKey: string;
  /** The selection is dropped when this changes (another list or filter). */
  scopeKey: string;
  folders: Folder[];
  folderId: string | null;
  /** The folder tree is loaded, so the folder tools may be offered. */
  ready: boolean;
  rootLabel: string;
  select: (id: string | null, replace?: boolean) => void;
  reload: () => Promise<void>;
  /** Called after an item was moved, so the section reloads its own list. */
  afterChange: () => void;
  bulk: (kind: BulkKind, ids: string[], operation: BulkOperation) => Promise<BulkResult>;
  impact: (id: string) => Promise<FolderImpact>;
  save: (id: string | null, input: FolderSaveInput) => Promise<unknown>;
  shareSearch: (term: string) => Promise<FolderShareUser[]>;
  roleOptions: readonly string[];
  itemTitle: (item: Item) => string;
  /** An item that cannot leave its place (a longread exercise) has no menu and no drag. */
  movable: (item: Item) => boolean;
  /** Whether items can be deleted from the selection bar and the menu (tests) or only moved (courses). */
  canDeleteItems: boolean;
  drag: ReturnType<typeof folderDrag>;
  reasonKey: (reason: string) => string;
  text: { settings: string; forbidden: string; deleteFolders: string; unfile: string; deleteItems?: string };
};
