import { useState, type ReactNode } from 'react';
import { offerUndo } from '../shared/shell/undo.js';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';

import { ManageDialog, NameDialog, PickerDialog } from './materialProjects/projectDialogs.js';
import { AdminPageLayout, type AdminNavItem } from '../shared/adminPage.js';
import { createAssessmentDraft } from '../shared/api/assessments.js';
import { createChecklist } from '../shared/api/checklists.js';
import { createCourse, listCourseSummaries } from '../shared/api/courses.js';
import { createLongread } from '../shared/api/longreads.js';
import {
  createProject, createProjectItem, deleteProjectItem, getProject, listFavoriteItems, listProjectItems, listProjects, listRecentItems, listTrashItems,
  renameProjectItem, restoreProjectItem, setProjectItemFavorite,
  type ItemKind, type NewItem, type ProjectDetail, type ProjectItem, type ProjectListItem,
} from '../shared/api/materialProjects.js';
import { formatNullableDate } from '../shared/formatDate.js';
import { useSession } from '../shared/session.js';
import { Button, EmptyState, MoreMenu, Menu, PageState, TableWrap } from '../shared/ui.js';
import { useAsyncData } from '../shared/useAsyncData.js';

type View = 'library' | 'recent' | 'favorites' | 'available' | 'trash';
const VIEWS: readonly View[] = ['library', 'recent', 'favorites', 'available', 'trash'];
const CREATE_KINDS: readonly ItemKind[] = ['folder', 'course', 'path', 'longread', 'checklist', 'test', 'task', 'link'];

const asView = (value: string | null): View => VIEWS.find((view) => view === value) ?? 'library';
const authError = (t: (key: string, fallback: string) => string) => ({ unauthenticated: t('admin.sessionExpired', 'Your session expired. Sign in again.'), error: t('admin.mp.loadError', 'Unable to load the data. Try again later.') });

function itemLink(item: ProjectItem): string | null {
  if (item.url) return item.url;
  if (item.refType === 'course' && item.refId) return `/admin/courses/${item.refId}`;
  if (item.refType === 'longread' && item.refId) return `/admin/longreads/${item.refId}`;
  if (item.refType === 'assessment' && item.refId) return `/admin/assessments/${item.refId}/edit`;
  if (item.refType === 'checklist') return '/admin/checklists';
  return null;
}

function ItemName({ item, onOpenFolder }: { item: ProjectItem; onOpenFolder?: (id: string) => void }) {
  const { t } = useTranslation();
  const link = itemLink(item);
  if (item.kind === 'folder') return onOpenFolder ? <button className="mp-name" onClick={() => onOpenFolder(item.id)} type="button">📁 {item.title}</button> : <span>📁 {item.title}</span>;
  if (item.missing) return <span>{item.title} <small className="hm-muted">{t('admin.mp.missing', 'removed from the library')}</small></span>;
  if (!link) return <span>{item.title}</span>;
  return link.startsWith('http') ? <a href={link} rel="noreferrer noopener" target="_blank">{item.title}</a> : <Link to={link}>{item.title}</Link>;
}

type RowActions = { canEdit: boolean; canAssign: boolean; onOpenFolder?: (id: string) => void; onFavorite: (item: ProjectItem) => void; onRename: (item: ProjectItem) => void; onDelete: (item: ProjectItem) => void; showProject?: boolean };

function ItemsTable({ items, actions, trash, onRestore }: { items: ProjectItem[]; actions?: RowActions; trash?: boolean; onRestore?: (item: ProjectItem) => void }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? i18n.language ?? 'en';
  return (
    <TableWrap>
      <table className="rp-table">
        <thead>
          <tr>
            <th scope="col">{t('admin.mp.col.name', 'Name')}</th>
            <th scope="col">{t('admin.mp.col.type', 'Type')}</th>
            <th scope="col">{trash || actions?.showProject ? t('admin.mp.col.project', 'Project') : t('admin.mp.col.assignments', 'Assignments')}</th>
            <th scope="col">{t('admin.mp.col.changed', 'Changed')}</th>
            <th scope="col"><span className="ui-visually-hidden">{t('admin.mp.col.actions', 'Actions')}</span></th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.id}>
              <td><ItemName item={item} onOpenFolder={actions?.onOpenFolder} /></td>
              <td>{t(`admin.mp.kind.${item.kind}`, item.kind)}</td>
              <td>
                {trash || actions?.showProject ? (item.projectName ?? '—') : actions?.canAssign && item.kind !== 'folder' && item.kind !== 'link'
                  ? <Link to="/admin/assignments">{t('admin.mp.assign', 'Assign')}</Link> : '—'}
              </td>
              <td>{formatNullableDate(item.updatedAt, '—', lang)}</td>
              <td className="mp-actions">
                {trash && onRestore && <Button onClick={() => onRestore(item)} size="sm" type="button" variant="secondary">{t('admin.mp.restore', 'Restore')}</Button>}
                {actions && item.kind !== 'folder' && (
                  <button aria-label={item.favorite ? t('admin.mp.unfavorite', 'Remove from favorites') : t('admin.mp.favorite', 'Add to favorites')} aria-pressed={item.favorite} className="ds-button ds-button--text ds-button--icon" onClick={() => actions.onFavorite(item)} type="button">{item.favorite ? '★' : '☆'}</button>
                )}
                {actions?.canEdit && (
                  <MoreMenu label={t('admin.mp.rowMenu', 'Actions for {{name}}', { name: item.title })}>
                    {!item.refType && <button onClick={() => actions.onRename(item)} role="menuitem" type="button">{t('admin.mp.renameItem', 'Rename')}</button>}
                    <button onClick={() => actions.onDelete(item)} role="menuitem" type="button">{t('admin.mp.deleteItem', 'Move to trash')}</button>
                  </MoreMenu>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableWrap>
  );
}

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part.slice(0, 1).toUpperCase()).join('');

function CreateMenu({ label, onPick, primary }: { label: string; onPick: (kind: ItemKind) => void; primary?: boolean }) {
  const { t } = useTranslation();
  return (
    <Menu align="end" buttonClassName={`ds-button ${primary ? 'ds-button--primary' : 'ds-button--secondary'} ds-button--md`} label={<>＋ {label} ▾</>}>
      {CREATE_KINDS.map((kind) => <button key={kind} onClick={() => onPick(kind)} role="menuitem" type="button">{t(`admin.mp.kind.${kind}`, kind)}</button>)}
    </Menu>
  );
}

function ProjectView({ projectId, folderId, onOpenFolder, onChanged, onGone }: { projectId: string; folderId: string | null; onOpenFolder: (id: string | null) => void; onChanged: () => void; onGone: () => void }) {
  const { t } = useTranslation();
  const { currentUser } = useSession();
  const [stamp, setStamp] = useState(0);
  const [search, setSearch] = useState('');
  const [dialog, setDialog] = useState<{ type: 'create'; kind: ItemKind } | { type: 'rename'; item: ProjectItem } | 'manage' | 'pick' | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const messages = authError(t);
  const detail = useAsyncData<ProjectDetail>((signal) => getProject(projectId, signal), [projectId, stamp], messages);
  const list = useAsyncData((signal) => listProjectItems(projectId, { parentId: folderId, search: search.trim() }, signal), [projectId, folderId, search, stamp], messages);
  const reload = () => { setStamp((value) => value + 1); onChanged(); };

  async function act(action: () => Promise<unknown>) {
    setProblem(null);
    try { await action(); reload(); } catch { setProblem(t('admin.mp.saveError', 'Unable to save. Try again later.')); }
  }

  /** Course, longread, checklist and test also become a real draft in the library; the project holds a link to it. */
  async function create(kind: ItemKind, title: string, url: string) {
    const parentId = folderId ?? undefined;
    let input: NewItem = { kind, title, parentId, ...(kind === 'link' ? { url } : {}) };
    if (kind === 'course') {
      const created = await createCourse({ organizationId: currentUser!.organizationId, title, slug: `course-${crypto.randomUUID().slice(0, 8)}` });
      input = { ...input, refType: 'course', refId: created.id };
    } else if (kind === 'longread') {
      input = { ...input, refType: 'longread', refId: (await createLongread(title)).id };
    } else if (kind === 'checklist') {
      const created = await createChecklist(currentUser!.organizationId, { title, scoringMode: 'sum_points', passThreshold: 80, requiresReview: false });
      input = { ...input, refType: 'checklist', refId: created.id };
    } else if (kind === 'test') {
      input = { ...input, refType: 'assessment', refId: (await createAssessmentDraft(currentUser!.organizationId, title)).id };
    }
    await createProjectItem(projectId, input);
    setDialog(null);
    reload();
  }

  if (detail.state.status === 'loading') return <PageState message={t('admin.mp.loading', 'Loading...')} variant="loading" />;
  if (detail.state.status === 'notFound') return <EmptyState message={t('admin.mp.gone', 'The project is not found or was deleted.')} title={t('admin.mp.title', 'Learning materials')} action={<Button onClick={onGone} type="button" variant="secondary">{t('admin.mp.back', 'Back')}</Button>} />;
  if (detail.state.status !== 'loaded') return <PageState message={detail.state.message} variant="error" />;
  const project = detail.state.data;
  const canEdit = project.role === 'owner' || project.role === 'editor';
  const items = list.state.status === 'loaded' ? list.state.data : null;
  const kindLabel = (kind: ItemKind) => t(`admin.mp.kind.${kind}`, kind);

  return (
    <section aria-labelledby="mp-project-title" className="mp-project">
      <header className="mp-head">
        <h2 id="mp-project-title">{project.name}</h2>
        {canEdit && <button aria-label={t('admin.mp.addExisting', 'Add existing')} className="ds-button ds-button--secondary ds-button--md ds-button--icon mp-up" onClick={() => setDialog('pick')} type="button">⬆</button>}
        {canEdit && <CreateMenu label={t('admin.mp.create', 'Create')} onPick={(kind) => setDialog({ type: 'create', kind })} primary />}
      </header>
      <div className="mp-who">
        <ul aria-label={t('admin.mp.members', 'Project members')} className="mp-avatars">
          {project.members.slice(0, 4).map((member, index) => <li className={`mp-av mp-av--${index % 4}`} key={member.userId} title={member.name}>{initials(member.name)}</li>)}
        </ul>
        <button aria-label={t('admin.mp.addMembers', 'Add members')} className="mp-round" onClick={() => setDialog('manage')} type="button">+</button>
        <button aria-label={t('admin.mp.manage', 'Project management')} className="mp-round" onClick={() => setDialog('manage')} type="button">⋯</button>
        <span className="hm-muted">{t(`admin.mp.role.${project.role}`, project.role)}</span>
      </div>
      <label className="mp-search"><span aria-hidden="true">⌕</span><input aria-label={t('admin.mp.search', 'Search by name')} onChange={(event) => setSearch(event.target.value)} placeholder={t('admin.mp.search', 'Search by name')} type="search" value={search} /></label>
      {list.state.status === 'loaded' && items && items.path.length > 0 && !search.trim() && (
        <nav aria-label={t('admin.mp.breadcrumbs', 'Folder path')} className="mp-crumbs">
          <button onClick={() => onOpenFolder(null)} type="button">{project.name}</button>
          {items.path.map((step) => <span key={step.id}> › <button onClick={() => onOpenFolder(step.id)} type="button">{step.title}</button></span>)}
        </nav>
      )}
      {problem && <p role="alert">{problem}</p>}
      {list.state.status === 'loading' && <PageState message={t('admin.mp.loading', 'Loading...')} variant="loading" />}
      {list.state.status === 'error' && <PageState message={list.state.message} variant="error" />}
      {items && items.items.length === 0 && (
        <div className="mp-empty" role="status">
          {!search.trim() && <span aria-hidden="true" className="mp-empty__icon">🗀</span>}
          {!search.trim() && <h3>{t('admin.mp.empty', 'It is empty here yet')}</h3>}
          <p>{search.trim() ? t('admin.mp.nothingFound', 'Nothing found.') : canEdit ? t('admin.mp.emptyEdit', 'Press «Create» to add a folder, course, test or link. You fill it yourself.') : t('admin.mp.emptyRead', 'There is nothing in this project yet.')}</p>
          {canEdit && !search.trim() && <CreateMenu label={t('admin.mp.create', 'Create')} onPick={(kind) => setDialog({ type: 'create', kind })} primary />}
        </div>
      )}
      {items && items.items.length > 0 && (
        <ItemsTable actions={{
          canEdit, canAssign: project.role === 'assigner' || canEdit, showProject: Boolean(search.trim()),
          onOpenFolder: (id) => { setSearch(''); onOpenFolder(id); },
          onFavorite: (item) => { void act(() => setProjectItemFavorite(projectId, item.id, !item.favorite)); },
          onRename: (item) => setDialog({ type: 'rename', item }),
          onDelete: (item) => { void act(async () => { await deleteProjectItem(projectId, item.id); offerUndo(t('shell.undo.done'), async () => { await restoreProjectItem(projectId, item.id); reload(); }); }); },
        }} items={items.items} />
      )}
      <NameDialog label={t('admin.mp.name', 'Name')} onClose={() => setDialog(null)} open={typeof dialog === 'object' && dialog !== null && dialog.type === 'create'}
        onSubmit={(name, url) => create(typeof dialog === 'object' && dialog && dialog.type === 'create' ? dialog.kind : 'folder', name, url)}
        title={typeof dialog === 'object' && dialog && dialog.type === 'create' ? kindLabel(dialog.kind) : ''} withUrl={typeof dialog === 'object' && dialog !== null && dialog.type === 'create' && dialog.kind === 'link'} />
      <NameDialog initial={typeof dialog === 'object' && dialog && dialog.type === 'rename' ? dialog.item.title : ''} label={t('admin.mp.name', 'Name')} onClose={() => setDialog(null)} open={typeof dialog === 'object' && dialog !== null && dialog.type === 'rename'}
        onSubmit={async (name) => { if (typeof dialog === 'object' && dialog && dialog.type === 'rename') await renameProjectItem(projectId, dialog.item.id, name); setDialog(null); reload(); }}
        title={t('admin.mp.renameItem', 'Rename')} />
      <PickerDialog onClose={() => setDialog(null)} onPick={async (input) => { await createProjectItem(projectId, { ...input, parentId: folderId ?? undefined }); setDialog(null); reload(); }} open={dialog === 'pick'} />
      <ManageDialog onChanged={reload} onClose={() => setDialog(null)} onDeleted={() => { setDialog(null); onGone(); }} open={dialog === 'manage'} project={project} />
    </section>
  );
}

function ListView({ view, projects, onChanged }: { view: Exclude<View, 'library'>; projects: ProjectListItem[]; onChanged: () => void }) {
  const { t } = useTranslation();
  const [stamp, setStamp] = useState(0);
  const [, setParams] = useSearchParams();
  const messages = authError(t);
  const loaded = useAsyncData<ProjectItem[]>((signal) => view === 'recent' ? listRecentItems(signal) : view === 'favorites' ? listFavoriteItems(signal) : view === 'trash' ? listTrashItems(signal) : Promise.resolve([]), [view, stamp], messages);
  const title = t(`admin.mp.view.${view}`, view);

  if (view === 'available') {
    const others = projects.filter((project) => project.role !== 'owner');
    return (
      <section aria-labelledby="mp-view-title"><h2 id="mp-view-title">{title}</h2>
        {others.length === 0 ? <EmptyState message={t('admin.mp.availableEmpty', 'Nobody has shared a project with you yet.')} /> : (
          <ul className="mp-cards">{others.map((project) => <li key={project.id}><button onClick={() => setParams({ p: project.id })} type="button"><b>{project.name}</b><small>{t(`admin.mp.role.${project.role}`, project.role)}</small></button></li>)}</ul>
        )}
      </section>
    );
  }
  if (loaded.state.status === 'loading') return <PageState message={t('admin.mp.loading', 'Loading...')} variant="loading" />;
  if (loaded.state.status !== 'loaded') return <PageState message={loaded.state.status === 'notFound' ? '' : loaded.state.message} variant="error" />;
  const rows = loaded.state.data;
  const refresh = () => { setStamp((value) => value + 1); onChanged(); };
  return (
    <section aria-labelledby="mp-view-title"><h2 id="mp-view-title">{title}</h2>
      {rows.length === 0 ? <EmptyState message={t(`admin.mp.${view}Empty`, 'Nothing here yet.')} /> : (
        <ItemsTable
          actions={view === 'trash' ? undefined : { canEdit: false, canAssign: false, showProject: true, onFavorite: (item) => { void setProjectItemFavorite(item.projectId, item.id, !item.favorite).then(refresh); }, onRename: () => undefined, onDelete: () => undefined }}
          items={rows} onRestore={(item) => { void restoreProjectItem(item.projectId, item.id).then(refresh); }} trash={view === 'trash'} />
      )}
    </section>
  );
}

function LibraryView() {
  const { t } = useTranslation();
  const loaded = useAsyncData((signal) => listCourseSummaries({ pageSize: 50 }).then((page) => (signal.aborted ? [] : page.items)), [], authError(t));
  if (loaded.state.status === 'loading') return <PageState message={t('admin.mp.loading', 'Loading...')} variant="loading" />;
  if (loaded.state.status !== 'loaded') return <PageState message={loaded.state.status === 'notFound' ? '' : loaded.state.message} variant="error" />;
  const courses = loaded.state.data;
  return (
    <section aria-labelledby="mp-view-title"><h2 id="mp-view-title">{t('admin.mp.view.library', 'Course library')}</h2>
      {courses.length === 0 ? <EmptyState message={t('admin.mp.libraryEmpty', 'There are no courses yet.')} /> : (
        <ul className="mp-cards">{courses.map((course) => <li key={course.id}><Link to={`/admin/courses/${course.id}`}><b>{course.title}</b><small>{course.status}</small></Link></li>)}</ul>
      )}
    </section>
  );
}

function Workspace() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const [stamp, setStamp] = useState(0);
  const [creating, setCreating] = useState(false);
  const projectId = params.get('p');
  const folderId = params.get('f');
  const view = asView(params.get('v'));
  const projects = useAsyncData((signal) => listProjects(signal).then((response) => response.items), [stamp], authError(t));
  const list = projects.state.status === 'loaded' ? projects.state.data : [];
  const mine = list.filter((project) => project.role === 'owner');

  return (
    <div className="mp-layout">
      <nav aria-label={t('admin.mp.title', 'Learning materials')} className="mp-panel">
        <h1>{t('admin.mp.title', 'Learning materials')}</h1>
        <ul>
          {VIEWS.map((value) => (
            <li key={value}><button aria-current={!projectId && view === value ? 'page' : undefined} onClick={() => setParams(value === 'library' ? {} : { v: value })} type="button">{t(`admin.mp.view.${value}`, value)}</button></li>
          ))}
        </ul>
        <div className="mp-panel__head">
          <h2>{t('admin.mp.projects', 'Projects')}</h2>
          <button aria-label={t('admin.mp.newProject', 'New project')} className="ds-button ds-button--text ds-button--icon" onClick={() => setCreating(true)} type="button">+</button>
        </div>
        {projects.state.status === 'error' && <p role="alert">{projects.state.message}</p>}
        <ul>
          {(mine.length ? mine : list).map((project) => (
            <li key={project.id}><button aria-current={projectId === project.id ? 'page' : undefined} onClick={() => setParams({ p: project.id })} type="button">{project.name}</button></li>
          ))}
        </ul>
        {list.length === 0 && projects.state.status === 'loaded' && <p className="hm-muted">{t('admin.mp.noProjects', 'No projects yet. Press «+» to make one.')}</p>}
      </nav>
      <div className="mp-main">
        {projectId ? (
          <ProjectView folderId={folderId} key={projectId} onChanged={() => setStamp((value) => value + 1)} onGone={() => { setParams({}); setStamp((value) => value + 1); }}
            onOpenFolder={(id) => setParams(id ? { p: projectId, f: id } : { p: projectId })} projectId={projectId} />
        ) : view === 'library' ? <LibraryView /> : <ListView onChanged={() => setStamp((value) => value + 1)} projects={list} view={view} />}
      </div>
      <NameDialog label={t('admin.mp.projectName', 'Project name')} onClose={() => setCreating(false)} open={creating}
        onSubmit={async (name) => { const made = await createProject(name); setCreating(false); setStamp((value) => value + 1); setParams({ p: made.id }); }}
        title={t('admin.mp.newProject', 'New project')} />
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
      <Workspace />
    </AdminPageLayout>
  );
}
