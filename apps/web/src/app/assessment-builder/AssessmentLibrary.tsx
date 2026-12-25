import { useMemo, type ReactNode, type Ref } from 'react';
import type { TFunction } from 'i18next';

import { bulkAssessmentFolders, getAssessmentFolderImpact, saveAssessmentFolder, searchAssessmentFolderShareCandidates, type AssessmentFolder } from '../../shared/api/assessmentFolders.js';
import { Button, PageState, Pagination, type Column } from '../../shared/ui.js';
import { FolderList } from '../../shared/folders/FolderLibraryList.js';
import { FolderContextMenu, FolderLibraryDialogs, FolderNotices } from '../../shared/folders/FolderLibraryParts.js';
import type { FolderLibraryAdapter } from '../../shared/folders/folderLibraryTypes.js';
import { folderPathLabel } from '../../shared/folders/folderTree.js';
import { useFolderLibrary, type FolderLibraryActions } from '../../shared/folders/useFolderLibrary.js';
import { AssessmentFolderNavigation, assessmentFolderDrop, startAssessmentDrag } from './AssessmentFolderNavigation.js';
import type { AssessmentListRow, useAssessmentList } from './useAssessmentList.js';
import type { useAssessmentFolders } from './useAssessmentFolders.js';

/** What the page header can ask of the library: the "+ Create → Folder" item opens the folder dialog owned here. */
export type AssessmentLibraryActions = FolderLibraryActions;

/** Skipped rows with one of these reasons have their own wording in the test library. */
const TEST_REASONS = ['forbidden', 'longread_exercise', 'attempt_in_progress'];

/** The test folders, described for the shared library (its API, texts and rules). */
function assessmentAdapter(
  list: ReturnType<typeof useAssessmentList>, library: ReturnType<typeof useAssessmentFolders>, folders: AssessmentFolder[],
): FolderLibraryAdapter<AssessmentListRow, AssessmentFolder> {
  return {
    itemKey: 'assessment', scopeKey: list.key, folders, folderId: library.id, ready: Boolean(library.data), rootLabel: library.rootLabel,
    select: library.select, reload: () => library.reload(), afterChange: () => list.reload(),
    bulk: (kind, ids, operation) => bulkAssessmentFolders(kind === 'item' ? 'assessment' : 'folder', ids, operation),
    impact: getAssessmentFolderImpact,
    save: saveAssessmentFolder,
    shareSearch: searchAssessmentFolderShareCandidates,
    roleOptions: ['instructor'],
    itemTitle: (item) => item.title,
    // A longread exercise cannot leave the root, so its row has neither the menu nor the drag.
    movable: (item) => !item.isLongreadExercise,
    canDeleteItems: true,
    drag: { start: startAssessmentDrag, drop: assessmentFolderDrop },
    reasonKey: (reason) => TEST_REASONS.includes(reason) ? `admin.assessmentBuilder.folders.reasons.${reason}` : `admin.checklists.bulk.reason.${reason}`,
    text: {
      settings: 'admin.assessmentBuilder.folders.settings', forbidden: 'admin.assessmentBuilder.folders.forbidden',
      deleteFolders: 'admin.assessmentBuilder.folders.deleteFolders', unfile: 'admin.assessmentBuilder.folders.unfile', deleteItems: 'admin.assessmentBuilder.folders.deleteTests',
    },
  };
}

export function AssessmentLibrary({ actionsRef, list, columns, library, renderActions, view = 'table', renderCard, t }: {
  actionsRef?: Ref<AssessmentLibraryActions>;
  list: ReturnType<typeof useAssessmentList>;
  columns: Column<AssessmentListRow>[];
  renderActions: (assessment: AssessmentListRow, move?: () => void) => ReactNode;
  library: ReturnType<typeof useAssessmentFolders>;
  /** Stage 27.16: `cards` shows folders as tiles and tests as the cards of `renderCard`, as in the reference. */
  view?: 'table' | 'cards';
  renderCard?: (assessment: AssessmentListRow, move?: () => void) => ReactNode;
  t: TFunction;
}) {
  const folders = useMemo(() => library.data?.folders ?? [], [library.data]);
  const adapter = assessmentAdapter(list, library, folders);
  const showFolders = !list.filtering && list.folder !== 'all' && list.page.page === 1;
  const lib = useFolderLibrary(adapter, list.page.items, showFolders, { actionsRef }, t);
  const moveOf = (item: AssessmentListRow) => library.data && !lib.busy && !item.isLongreadExercise ? () => lib.setMove([{ kind: 'item', item }]) : undefined;
  const emptyMessage = list.loading || list.error ? '' : list.filtering ? t('admin.checklists.folders.notFound') : t('admin.assessmentBuilder.folders.empty');

  const testColumns = columns.map((column): Column<AssessmentListRow> => ({
    ...column,
    render: (item) => {
      if (column.key === 'actions') return renderActions(item, moveOf(item));
      if (column.key !== 'title') return column.render(item);
      return <>
        {column.render(item)}
        {item.isLongreadExercise && <div>{t('admin.assessmentBuilder.folders.longread')}</div>}
        {list.folder === 'all' && item.folderId && <div>{folderPathLabel(folders, item.folderId)}</div>}
      </>;
    },
  }));

  return <div className="checklist-library assessment-library">
    {library.status === 'loading' && <PageState variant="loading" message={t('admin.assessmentBuilder.folders.loading')} />}
    {library.status === 'forbidden' && <PageState variant="error" message={t('admin.assessmentBuilder.folders.forbidden')} />}
    {library.status === 'error' && <>
      <PageState variant="error" message={t('admin.assessmentBuilder.folders.loadError')} />
      <Button variant="secondary" type="button" onClick={() => void library.reload()}>{t('admin.assessmentBuilder.folders.retry')}</Button>
    </>}
    {library.stale && <p role="status">{t('admin.checklists.folders.staleFolder')}</p>}
    <AssessmentFolderNavigation library={library} move={lib.drop} t={t} />
    <FolderNotices lib={lib} t={t} />

    {list.loading && <PageState variant="loading" message={t('admin.assessmentBuilder.loading')} />}
    {list.error && <>
      <PageState variant="error" message={t('admin.assessmentBuilder.loadError')} />
      <Button type="button" variant="secondary" onClick={list.reload}>{t('admin.assessmentBuilder.folders.retry')}</Button>
    </>}
    <FolderList a={adapter} lib={lib} t={t} options={{
      label: t('admin.assessmentBuilder.title'), emptyMessage, columns: testColumns, nameColumnKey: 'title', view, cardsContextMenu: false,
      renderCard: renderCard && ((item, move) => renderCard(item, move)),
      folderContents: (folder) => t('admin.assessmentBuilder.folders.contents', { folders: folder.childFolderCount, tests: folder.assessmentCount }),
      selectAllLabel: t('admin.assessmentBuilder.folders.selectAll'),
      itemRowLabel: (item) => t('admin.assessmentBuilder.folders.selectTest', { title: item.title }),
      density: 'dense', sort: list.tableSort,
      onSortChange: ({ key, direction }) => list.set({ sort: key, direction: direction === 'ascending' ? 'asc' : 'desc' }),
    }} />

    <FolderContextMenu a={adapter} lib={lib} t={t} />

    <Pagination page={list.page.page} pageSize={list.page.pageSize} total={list.page.total}
      onPage={(page) => list.set({ page: page === 1 ? '' : String(page) })}
      label={t('admin.assessmentBuilder.list.pagination')}
      prevLabel={t('admin.assessmentBuilder.list.previous')} nextLabel={t('admin.assessmentBuilder.list.next')} />

    <FolderLibraryDialogs a={adapter} lib={lib} t={t} />
  </div>;
}
