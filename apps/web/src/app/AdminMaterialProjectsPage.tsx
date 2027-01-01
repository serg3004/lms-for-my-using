import { useState, type ReactNode } from 'react';
import { offerUndo } from '../shared/shell/undo.js';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';

import type { FolderColor } from '@lms/shared/constants/folder-colors';

import { NameDialog } from './materialProjects/projectDialogs.js';
import { ItemsTable } from './materialProjects/ItemsTable.js';
import { referenceFor } from '../features/material-projects/createProjectObject.js';
import { BulkBar, Crumbs, EmptyProject, ProjectDialogs, ProjectHead, ProjectSearch, type ProjectDialog } from './materialProjects/ProjectParts.js';
import { AdminPageLayout, type AdminNavItem } from '../shared/adminPage.js';
import {
  createProject, createProjectItem, deleteProjectItem, getProject, listFavoriteItems, listProjectItems, listProjects, listRecentItems, listTrashItems,
  renameProjectItem, restoreProjectItem, setProjectItemFavorite,
  type ItemKind, type ProjectDetail, type ProjectItem, type ProjectListItem,
} from '../shared/api/materialProjects.js';
import { LineIcon } from '../shared/lineIcons.js';
import { useRights, when } from '../shared/rights.js';
import { useSession } from '../shared/session.js';
import { Button, EmptyState, PageState } from '../shared/ui.js';
import { useAsyncData } from '../shared/useAsyncData.js';
import { useUrlState } from '../shared/urlState.js';

type View = 'recent' | 'favorites' | 'available' | 'trash';
const VIEWS: readonly View[] = ['recent', 'favorites', 'available', 'trash'];

const asView = (value: string | null): View | null => VIEWS.find((view) => view === value) ?? null;
const authError = (t: (key: string, fallback: string) => string) => ({ unauthenticated: t('admin.sessionExpired', 'Your session expired. Sign in again.'), error: t('admin.mp.loadError', 'Unable to load the data. Try again later.') });

function ProjectView({ projectId, folderId, onOpenFolder, onChanged, onGone }: { projectId: string; folderId: string | null; onOpenFolder: (id: string | null) => void; onChanged: () => void; onGone: () => void }) {
  const { t } = useTranslation();
  const { currentUser } = useSession();
  const rights = useRights();
  const [stamp, setStamp] = useState(0);
  const [search, setSearch] = useUrlState('q', '');
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [dialog, setDialog] = useState<ProjectDialog>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const messages = authError(t);
  const detail = useAsyncData<ProjectDetail>((signal) => getProject(projectId, signal), [projectId, stamp], messages);
  const list = useAsyncData((signal) => listProjectItems(projectId, { parentId: folderId, search: search.trim() }, signal), [projectId, folderId, search, stamp], messages);
  const reload = () => { setPicked(new Set()); setStamp((value) => value + 1); onChanged(); };

  async function act(action: () => Promise<unknown>) {
    setProblem(null);
    try { await action(); reload(); } catch { setProblem(t('admin.mp.saveError', 'Unable to save. Try again later.')); }
  }

  async function create(kind: ItemKind, title: string, url: string, color: FolderColor) {
    const reference = await referenceFor(kind, currentUser!.organizationId, title);
    await createProjectItem(projectId, { kind, title, parentId: folderId ?? undefined, ...(kind === 'link' ? { url } : {}), ...(kind === 'folder' ? { color } : {}), ...reference });
    setDialog(null);
    reload();
  }

  if (detail.state.status === 'loading') return <PageState message={t('admin.mp.loading', 'Loading...')} variant="loading" />;
  if (detail.state.status === 'notFound') return <EmptyState message={t('admin.mp.gone', 'The project is not found or was deleted.')} title={t('admin.mp.title', 'Learning materials')} action={<Button onClick={onGone} type="button" variant="secondary">{t('admin.mp.back', 'Back')}</Button>} />;
  if (detail.state.status !== 'loaded') return <PageState message={detail.state.message} variant="error" />;
  const project = detail.state.data;
  const canEdit = project.role === 'owner' || project.role === 'editor';
  const items = list.state.status === 'loaded' ? list.state.data : null;
  const select = (ids: string[], on: boolean) => setPicked((current) => { const next = new Set(current); for (const id of ids) { if (on) next.add(id); else next.delete(id); } return next; });
  const chosen = items ? items.items.filter((item) => picked.has(item.id)) : [];
  const searching = search.trim() !== ''; const closeDialog = () => setDialog(null);

  return (
    <section aria-labelledby="mp-project-title" className="lm-project">
      <ProjectHead canEdit={canEdit} onDialog={setDialog} project={project} />
      <ProjectSearch onChange={setSearch} value={search} />
      {items && items.path.length > 0 && !searching ? <Crumbs name={project.name} onOpen={onOpenFolder} path={items.path} /> : null}
      {problem ? <p role="alert">{problem}</p> : null}
      {chosen.length > 0 ? (
        <BulkBar
          canEdit={canEdit} count={chosen.length} onClear={() => setPicked(new Set())}
          onDelete={() => { void act(async () => { for (const item of chosen) await deleteProjectItem(projectId, item.id); }); }}
          onFavorite={() => { void act(async () => { for (const item of chosen.filter((entry) => !entry.favorite && entry.kind !== 'folder')) await setProjectItemFavorite(projectId, item.id, true); }); }}
        />
      ) : null}
      {list.state.status === 'loading' ? <PageState message={t('admin.mp.loading', 'Loading...')} variant="loading" /> : null}
      {list.state.status === 'error' ? <PageState message={list.state.message} variant="error" /> : null}
      {items && items.items.length === 0 ? <EmptyProject canEdit={canEdit} onCreate={(kind) => setDialog({ type: 'create', kind })} searching={searching} /> : null}
      {items && items.items.length > 0 ? (
        <ItemsTable actions={{
          canEdit, canAssign: project.role === 'assigner' || canEdit, showProject: searching,
          selected: picked, onSelect: when(rights.author, select),
          onOpenFolder: (id) => { setSearch(''); onOpenFolder(id); },
          onFavorite: when(rights.author, (item: ProjectItem) => { void act(() => setProjectItemFavorite(projectId, item.id, !item.favorite)); }),
          onRename: (item) => setDialog({ type: 'rename', item }),
          onDelete: (item) => { void act(async () => { await deleteProjectItem(projectId, item.id); offerUndo(t('shell.undo.done'), async () => { await restoreProjectItem(projectId, item.id); reload(); }); }); },
        }} items={items.items} />
      ) : null}
      <ProjectDialogs
        dialog={dialog} onChanged={reload} onClose={closeDialog} onCreate={create} onGone={() => { closeDialog(); onGone(); }}
        onPick={async (inputs) => { for (const input of inputs) await createProjectItem(projectId, { ...input, parentId: folderId ?? undefined }); closeDialog(); reload(); }}
        onRename={async (item, name) => { await renameProjectItem(projectId, item.id, name); closeDialog(); reload(); }}
        project={project}
      />
    </section>
  );
}

function ListView({ view, projects, onChanged }: { view: View; projects: ProjectListItem[]; onChanged: () => void }) {
  const rights = useRights();
  const { t } = useTranslation();
  const [stamp, setStamp] = useState(0);
  const [, setParams] = useSearchParams();
  const messages = authError(t);
  const loaded = useAsyncData<ProjectItem[]>((signal) => view === 'recent' ? listRecentItems(signal) : view === 'favorites' ? listFavoriteItems(signal) : view === 'trash' ? listTrashItems(signal) : Promise.resolve([]), [view, stamp], messages);
  const title = t(`admin.mp.view.${view}`, view);

  if (view === 'available') {
    const others = projects.filter((project) => project.role !== 'owner');
    return (
      <section aria-labelledby="mp-view-title"><div className="lm-head"><div><h2 id="mp-view-title">{title}</h2></div></div>
        {others.length === 0 ? <div className="lm-empty" role="status"><LineIcon name="folder" size={44} /><b>{t('admin.mp.availableEmpty', 'Nobody has shared a project with you yet.')}</b></div> : (
          <ul className="lm-cards">{others.map((project) => <li key={project.id}><button onClick={() => setParams({ p: project.id })} type="button"><b>{project.name}</b><small>{t(`admin.mp.role.${project.role}`, project.role)}</small></button></li>)}</ul>
        )}
      </section>
    );
  }
  if (loaded.state.status === 'loading') return <PageState message={t('admin.mp.loading', 'Loading...')} variant="loading" />;
  if (loaded.state.status !== 'loaded') return <PageState message={loaded.state.status === 'notFound' ? '' : loaded.state.message} variant="error" />;
  const rows = loaded.state.data;
  const refresh = () => { setStamp((value) => value + 1); onChanged(); };
  return (
    <section aria-labelledby="mp-view-title"><div className="lm-head"><div><h2 id="mp-view-title">{title}</h2></div></div>
      {rows.length === 0 ? <div className="lm-empty" role="status"><LineIcon name="folder" size={44} /><b>{t(`admin.mp.${view}Empty`, 'Nothing here yet.')}</b></div> : (
        <ItemsTable
          actions={view === 'trash' ? undefined : { canEdit: false, canAssign: false, showProject: true, onFavorite: when(rights.author, (item: ProjectItem) => { void setProjectItemFavorite(item.projectId, item.id, !item.favorite).then(refresh); }), onRename: () => undefined, onDelete: () => undefined }}
          items={rows} onRestore={(item) => { void restoreProjectItem(item.projectId, item.id).then(refresh); }} trash={view === 'trash'} />
      )}
    </section>
  );
}

function Workspace() {
  const { t } = useTranslation();
  const rights = useRights();
  const [params, setParams] = useSearchParams();
  const [stamp, setStamp] = useState(0);
  const [creating, setCreating] = useState(false);
  const folderId = params.get('f');
  const view = asView(params.get('v'));
  const projects = useAsyncData((signal) => listProjects(signal).then((response) => response.items), [stamp], authError(t));
  const list = projects.state.status === 'loaded' ? projects.state.data : [];
  const mine = list.filter((project) => project.role === 'owner');
  // Like the reference: without a choice the first project of the person is open.
  const projectId = params.get('p') ?? (view ? null : (mine[0] ?? list[0])?.id ?? null);

  return (
    <div className="lm-w">
      <nav aria-label={t('admin.mp.title', 'Learning materials')} className="lm-side">
        <h1>{t('admin.mp.title', 'Learning materials')}</h1>
        <Link className="lm-item" to="/admin/courses"><LineIcon name="book" size={18} /> {t('admin.mp.view.library', 'Course library')}</Link>
        <div className="lm-nav">
          {VIEWS.filter((value) => rights.author || value !== 'trash').map((value) => (
            <button aria-current={!projectId && view === value ? 'page' : undefined} className="lm-item" key={value} onClick={() => setParams({ v: value })} type="button">{t(`admin.mp.view.${value}`, value)}</button>
          ))}
        </div>
        <div className="lm-ph">
          <span>{t('admin.mp.projects', 'Projects')}</span>
          {rights.author ? <button aria-label={t('admin.mp.newProject', 'New project')} className="lm-plus" onClick={() => setCreating(true)} type="button"><LineIcon name="plus" size={18} /></button> : null}
        </div>
        {projects.state.status === 'error' && <p role="alert">{projects.state.message}</p>}
        <div className="lm-projects">
          {(mine.length ? mine : list).map((project) => (
            <button aria-current={projectId === project.id ? 'page' : undefined} className="lm-item" key={project.id} onClick={() => setParams({ p: project.id })} type="button"><span>{project.name}</span></button>
          ))}
        </div>
        {list.length === 0 && projects.state.status === 'loaded' && <p className="lm-none">{t('admin.mp.noProjects', 'No projects yet. Press «+» to make one.')}</p>}
      </nav>
      <div className="lm-main">
        {projectId ? (
          <ProjectView folderId={folderId} key={projectId} onChanged={() => setStamp((value) => value + 1)} onGone={() => { setParams({}); setStamp((value) => value + 1); }}
            onOpenFolder={(id) => setParams(id ? { p: projectId, f: id } : { p: projectId })} projectId={projectId} />
        ) : projects.state.status === 'loading' ? <PageState message={t('admin.mp.loading', 'Loading...')} variant="loading" />
          : <ListView onChanged={() => setStamp((value) => value + 1)} projects={list} view={view ?? 'recent'} />}
      </div>
      <NameDialog label={t('admin.mp.projectName', 'Project name')} note={t('learn.lm.newProjectNote')} onClose={() => setCreating(false)} open={creating} placeholder={t('learn.lm.newProjectPh')}
        onSubmit={async (name) => { const made = await createProject(name); setCreating(false); setStamp((value) => value + 1); setParams({ p: made.id }); }}
        submitLabel={t('learn.lm.createBtn')} title={t('admin.mp.newProject', 'New project')} />
    </div>
  );
}

export function AdminMaterialProjectsPage(): ReactNode {
  const { t } = useTranslation();
  const navItems: AdminNavItem[] = [
    { label: t('admin.navLink', 'Admin'), href: '/admin' },
    { label: t('admin.mp.title', 'Learning materials'), href: '/admin/material-projects', isCurrent: true },
  ];
  return (
    <AdminPageLayout brandLabel={t('admin.navLink', 'Admin')} navItems={navItems} sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')}>
      <div className="hd-page lr-page"><Workspace /></div>
    </AdminPageLayout>
  );
}
