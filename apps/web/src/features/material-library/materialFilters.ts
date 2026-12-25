import type { LibraryMaterial, MaterialType } from '../../shared/api/materialLibrary.js';

export type MaterialSort = 'new' | 'name' | 'size' | 'use';

const SORTS: Record<MaterialSort, (a: LibraryMaterial, b: LibraryMaterial) => number> = {
  new: (a, b) => b.createdAt.localeCompare(a.createdAt),
  name: (a, b) => a.title.localeCompare(b.title),
  size: (a, b) => (b.sizeBytes ?? 0) - (a.sizeBytes ?? 0),
  use: (a, b) => b.usedIn.length - a.usedIn.length,
};

export type MaterialFilter = {
  query: string;
  type: 'all' | MaterialType;
  archive: boolean;
  sort: MaterialSort;
  /** The folder whose materials are shown when nothing is searched; `undefined` while the folders are not there (all are shown). */
  folder: string | null | undefined;
};

/** True while the person looks for something (the archive, a kind or a word): the folders are then left aside. */
export const isSearching = (filter: Pick<MaterialFilter, 'query' | 'type' | 'archive'>) => filter.archive || filter.type !== 'all' || filter.query.trim() !== '';

/** What the library shows: the active or the archived, of one kind, matching the search, in the open folder, in the chosen order. */
export function filterMaterials(materials: readonly LibraryMaterial[], filter: MaterialFilter): LibraryMaterial[] {
  const needle = filter.query.trim().toLowerCase();
  const searching = isSearching(filter);
  const matches = (material: LibraryMaterial) => {
    if ((material.status === 'archived') !== filter.archive) return false;
    if (filter.type !== 'all' && material.type !== filter.type) return false;
    if (needle && !`${material.title} ${material.description ?? ''}`.toLowerCase().includes(needle)) return false;
    return searching || filter.folder === undefined || material.folderId === filter.folder;
  };
  return materials.filter(matches).sort(SORTS[filter.sort]);
}
