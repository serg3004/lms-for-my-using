import type { TFunction } from 'i18next';

import { FolderBreadcrumbs } from '../../shared/folders/FolderTree.js';
import { folderDrag } from '../../shared/folders/folderDrag.js';
import { folderPath } from '../../shared/folders/folderTree.js';
import type { useAssessmentFolders } from './useAssessmentFolders.js';

const drag = folderDrag('application/x-lms-assessment');
export const startAssessmentDrag = drag.start;
export const assessmentFolderDrop = drag.drop;

export function AssessmentFolderNavigation({ library, move, t }: {
  library: ReturnType<typeof useAssessmentFolders>;
  move: (id: string, target: string | null) => void;
  t: TFunction;
}) {
  if (!library.data) return null;
  const { folders } = library.data;
  const root = library.rootLabel;
  const label = t('admin.checklists.folders.crumbs', 'Folder path');

  return <>
    <FolderBreadcrumbs folders={folderPath(folders, library.id)} label={label} rootLabel={root} onSelect={library.select} dropProps={(id) => assessmentFolderDrop(id, move)} />
  </>;
}
