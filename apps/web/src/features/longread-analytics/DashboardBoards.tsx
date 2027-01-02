import { useTranslation } from 'react-i18next';

import { Button, Dialog } from '../../shared/ui.js';
import { ConfirmDialog } from '../../shared/ConfirmDialog.js';
import type { useDashboards } from './useDashboards.js';

type Boards = ReturnType<typeof useDashboards>;

/** The dashboard tabs; in the layout mode also the name field and deleting. */
export function DashboardTabs({ baseId, boards: { dashboards, current, currentId, setCurrentId, labelOf, editing, draftName, setDraftName, setNaming, setDeleting } }: { baseId: string; boards: Boards }) {
  const { t } = useTranslation();
  return (
    <div className="lra-boards">
      <div className="lra-tabbar">
        <div aria-label={t('longreadLibraryAnalytics.dashboards', 'Dashboards')} className="lib-tabs" role="tablist">
          {dashboards?.map((dashboard) => <button aria-selected={dashboard.id === currentId} className="lra-tab" disabled={editing && dashboard.id !== currentId} key={dashboard.id} onClick={() => setCurrentId(dashboard.id)} role="tab" type="button">{labelOf(dashboard)}</button>)}
        </div>
        {!editing && <button className="lra-add" onClick={() => setNaming(true)} type="button">+ {t('longreadLibraryAnalytics.newDashboard', 'New dashboard')}</button>}
      </div>
      {editing && <div className="lra-rename">
        <label htmlFor={`${baseId}-name`}>{t('longreadLibraryAnalytics.dashboardName', 'Dashboard name')}</label>
        <input id={`${baseId}-name`} maxLength={60} onChange={(event) => setDraftName(event.target.value)} value={draftName} />
        {current && dashboards && dashboards.length > 1 && <Button onClick={() => setDeleting(true)} type="button" variant="ghost">{t('longreadLibraryAnalytics.deleteDashboard', 'Delete dashboard')}</Button>}
      </div>}
    </div>
  );
}

/** «New dashboard» and «Delete dashboard». */
export function DashboardWindows({ baseId, boards: { current, labelOf, naming, setNaming, newName, setNewName, deleting, setDeleting, busy, create, remove } }: { baseId: string; boards: Boards }) {
  const { t } = useTranslation();
  return <>
    <Dialog labelledBy={`${baseId}-new`} onClose={() => setNaming(false)} open={naming}>
      <h2 id={`${baseId}-new`}>{t('longreadLibraryAnalytics.newDashboard', 'New dashboard')}</h2>
      <form onSubmit={(event) => { event.preventDefault(); void create(); }}>
        <label htmlFor={`${baseId}-newname`}>{t('longreadLibraryAnalytics.dashboardName', 'Dashboard name')}</label>
        <input autoFocus id={`${baseId}-newname`} maxLength={60} onChange={(event) => setNewName(event.target.value)} value={newName} />
        <div className="admin-table-actions" style={{ justifyContent: 'flex-end' }}>
          <Button disabled={busy} onClick={() => setNaming(false)} type="button" variant="secondary">{t('common.cancel', 'Cancel')}</Button>
          <Button disabled={busy || !newName.trim()} type="submit" variant="primary">{t('longreadLibraryAnalytics.create', 'Create')}</Button>
        </div>
      </form>
    </Dialog>
    <ConfirmDialog busy={busy} cancelLabel={t('common.cancel', 'Cancel')} confirmLabel={t('longreadLibraryAnalytics.deleteDashboard', 'Delete dashboard')} danger
      message={t('longreadLibraryAnalytics.deleteMessage', 'The dashboard “{{name}}” will be deleted. The numbers stay as they are.', { name: current ? labelOf(current) : '' })}
      onCancel={() => setDeleting(false)} onConfirm={() => void remove()} open={deleting} title={t('longreadLibraryAnalytics.deleteDashboard', 'Delete dashboard')} />
  </>;
}
