import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { downloadQrPng } from '../features/admin-checklists/publicQr.js';
import { PrintSheetDialog, ScanPreviewDialog, WorkplaceDialog } from '../features/workplaces/WorkplaceDialogs.js';
import { MapPoints, WorkplaceCards } from '../features/workplaces/WorkplaceList.js';
import { AdminPageHeader, AdminPageLayout, type AdminNavItem } from '../shared/adminPage.js';
import { deleteWorkplace, listWorkplaces, workplaceLink, type Workplace } from '../shared/api/workplaces.js';
import { LineIcon } from '../shared/lineIcons.js';
import { useRights } from '../shared/rights.js';
import { Button } from '../shared/ui.js';
import { ConfirmDialog } from '../shared/ConfirmDialog.js';
import { useAsyncData } from '../shared/useAsyncData.js';

type Modal = { kind: 'edit'; workplace: Workplace | null } | { kind: 'scan'; workplace: Workplace } | { kind: 'print' } | null;

function Content() {
  const { t } = useTranslation();
  const canEdit = useRights().workplaces;
  const places = useAsyncData((signal) => listWorkplaces(signal), [], {
    unauthenticated: t('admin.sessionExpired', 'Your session expired. Sign in again.'),
    error: t('admin.workplaces.loadError', 'Unable to load the codes. Try again later.'),
  });
  const [modal, setModal] = useState<Modal>(null);
  const [removing, setRemoving] = useState<Workplace | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const all = places.state.status === 'loaded' ? places.state.data : [];
  const items = all.filter((item) => !item.mapOnly);
  const points = all.filter((item) => item.mapOnly);

  async function remove() {
    if (!removing) return;
    try {
      await deleteWorkplace(removing.id);
      setRemoving(null);
      await places.refresh();
    } catch {
      setRemoving(null);
      setNotice(t('admin.workplaces.deleteError', 'Unable to delete the code.'));
    }
  }

  async function download(item: Workplace) {
    try {
      await downloadQrPng(workplaceLink(item.token), item.name);
      setNotice(null);
    } catch {
      setNotice(t('admin.workplaces.downloadError', 'Unable to create the picture.'));
    }
  }

  const create = () => setModal({ kind: 'edit', workplace: null });
  const edit = (item: Workplace) => setModal({ kind: 'edit', workplace: item });
  const actions = (
    <>
      <Button className="lr-btn" onClick={() => setModal({ kind: 'print' })} type="button" variant="secondary"><LineIcon name="list" size={18} />{t('admin.workplaces.printButton', 'Sheet for printing')}</Button>
      {canEdit ? <Button className="lr-btn" onClick={create} type="button"><LineIcon name="plus" size={18} />{t('admin.workplaces.newButton', 'New code')}</Button> : null}
    </>
  );

  return (
    <>
      <AdminPageHeader
        eyebrow={t('admin.workplaces.eyebrow', 'Management')}
        primary={actions}
        subtitle={t('admin.workplaces.lead', 'Stick a code at the workplace: the employee scans it and at once opens the right checklist, course or instruction.')}
        title={t('admin.workplaces.title', 'Workplace QR codes')}
      />
      {notice ? <p className="rp-note rp-note--error" role="alert">{notice}</p> : null}
      <WorkplaceCards canEdit={canEdit} items={items} onCreate={create} onDownload={(item) => { void download(item); }} onEdit={edit} onRemove={setRemoving} onScan={(item) => setModal({ kind: 'scan', workplace: item })} state={places.state} />
      <MapPoints canEdit={canEdit} onEdit={edit} onRemove={setRemoving} points={points} />
      {modal?.kind === 'edit' ? <WorkplaceDialog onClose={() => setModal(null)} onSaved={() => { setModal(null); void places.refresh(); }} workplace={modal.workplace} /> : null}
      {modal?.kind === 'scan' ? <ScanPreviewDialog onClose={() => setModal(null)} workplace={modal.workplace} /> : null}
      {modal?.kind === 'print' ? <PrintSheetDialog onClose={() => setModal(null)} workplaces={items} /> : null}
      <ConfirmDialog
        cancelLabel={t('common.cancel', 'Cancel')}
        confirmLabel={t('admin.workplaces.delete', 'Delete')}
        danger
        message={t('admin.workplaces.deleteMessage', 'The sticker with this code will stop working.')}
        onCancel={() => setRemoving(null)}
        onConfirm={() => { void remove(); }}
        open={removing !== null}
        title={t('admin.workplaces.deleteTitle', 'Delete the code?')}
      />
    </>
  );
}

export function AdminWorkplacesPage(): ReactNode {
  const { t } = useTranslation();
  const navItems: AdminNavItem[] = [
    { label: t('admin.navLink', 'Admin'), href: '/admin' },
    { label: t('admin.workplaces.title', 'Workplace QR codes'), href: '/admin/workplaces', isCurrent: true },
  ];
  return (
    <AdminPageLayout brandLabel={t('admin.navLink', 'Admin')} navItems={navItems} sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')}>
      <Content />
    </AdminPageLayout>
  );
}
