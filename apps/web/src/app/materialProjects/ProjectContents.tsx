import { useTranslation } from 'react-i18next';

import { deleteProjectItem, restoreProjectItem, setProjectItemFavorite, type listProjectItems, type ProjectDetail, type ProjectItem } from '../../shared/api/materialProjects.js';
import type { AsyncDataState } from '../../shared/asyncData.js';
import { useRights, when } from '../../shared/rights.js';
import { offerUndo } from '../../shared/shell/undo.js';
import { PageState } from '../../shared/ui.js';
import { ItemsTable } from './ItemsTable.js';
import { BulkBar, EmptyProject } from './ProjectParts.js';
import type { useProjectActions } from './useProjectActions.js';

type ItemList = Awaited<ReturnType<typeof listProjectItems>>;

type Props = {
  projectId: string;
  project: ProjectDetail;
  items: ProjectItem[];
  actions: ReturnType<typeof useProjectActions>;
  onOpenFolder: (id: string | null) => void;
};

/** The records of the open folder, with what may be done to each. */
function ProjectRecords({ projectId, project, items, actions: { search, setSearch, picked, select, setDialog, reload, act }, onOpenFolder }: Props) {
  const { t } = useTranslation();
  const rights = useRights();
  const canEdit = project.role === 'owner' || project.role === 'editor';
  return (
    <ItemsTable actions={{
      canEdit, canAssign: project.role === 'assigner' || canEdit, showProject: search.trim() !== '',
      selected: picked, onSelect: when(rights.author, select),
      onOpenFolder: (id) => { setSearch(''); onOpenFolder(id); },
      onFavorite: when(rights.author, (item: ProjectItem) => { void act(() => setProjectItemFavorite(projectId, item.id, !item.favorite)); }),
      onRename: (item) => setDialog({ type: 'rename', item }),
      onDelete: (item) => { void act(async () => { await deleteProjectItem(projectId, item.id); offerUndo(t('shell.undo.done'), async () => { await restoreProjectItem(projectId, item.id); reload(); }); }); },
    }} items={items} />
  );
}

/** Under the search: the bar for the ticked records, then the list, or why there is none. */
export function ProjectContents({ projectId, project, list, actions, onOpenFolder }: Omit<Props, 'items'> & { list: AsyncDataState<ItemList> }) {
  const { t } = useTranslation();
  const { search, picked, setPicked, setDialog, act } = actions;
  const canEdit = project.role === 'owner' || project.role === 'editor';
  const items = list.status === 'loaded' ? list.data : null;
  const chosen = items ? items.items.filter((item) => picked.has(item.id)) : [];
  return (
    <>
      {chosen.length > 0 ? (
        <BulkBar
          canEdit={canEdit} count={chosen.length} onClear={() => setPicked(new Set())}
          onDelete={() => { void act(async () => { for (const item of chosen) await deleteProjectItem(projectId, item.id); }); }}
          onFavorite={() => { void act(async () => { for (const item of chosen.filter((entry) => !entry.favorite && entry.kind !== 'folder')) await setProjectItemFavorite(projectId, item.id, true); }); }}
        />
      ) : null}
      {list.status === 'loading' ? <PageState message={t('admin.mp.loading', 'Loading...')} variant="loading" /> : null}
      {list.status === 'error' ? <PageState message={list.message} variant="error" /> : null}
      {items && items.items.length === 0 ? <EmptyProject canEdit={canEdit} onCreate={(kind) => setDialog({ type: 'create', kind })} searching={search.trim() !== ''} /> : null}
      {items && items.items.length > 0 ? <ProjectRecords actions={actions} items={items.items} onOpenFolder={onOpenFolder} project={project} projectId={projectId} /> : null}
    </>
  );
}
