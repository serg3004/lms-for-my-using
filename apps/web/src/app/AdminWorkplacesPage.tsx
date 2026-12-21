import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { kindLabel, PrintSheetDialog, ScanPreviewDialog, WorkplaceDialog } from '../features/workplaces/WorkplaceDialogs.js';
import { WorkplaceQr } from '../features/workplaces/WorkplaceQr.js';
import { AdminPageHeader, AdminPageLayout, type AdminNavItem } from '../shared/adminPage.js';
import { deleteWorkplace, listWorkplaces, type Workplace } from '../shared/api/workplaces.js';
import { Button, ConfirmDialog, PageState } from '../shared/ui.js';
import { useAsyncData } from '../shared/useAsyncData.js';

type Modal = { kind: 'edit'; workplace: Workplace | null } | { kind: 'scan'; workplace: Workplace } | { kind: 'print' } | null;

function Content() {
  const { t } = useTranslation();
  const places = useAsyncData((signal) => listWorkplaces(signal), [], {
    unauthenticated: t('admin.sessionExpired', 'Your session expired. Sign in again.'),
    error: t('admin.workplaces.loadError', 'Unable to load the codes. Try again later.'),
  });
  const [modal, setModal] = useState<Modal>(null);
  const [removing, setRemoving] = useState<Workplace | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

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

  if (places.state.status === 'loading') return <PageState message={t('admin.workplaces.loading', 'Loading the codes...')} variant="loading" />;
  if (places.state.status !== 'loaded') return <PageState message={places.state.status === 'notFound' ? '' : places.state.message} title={t('admin.workplaces.title', 'Workplace QR codes')} variant="error" />;
  const items = places.state.data;

  return (
    <div className="es-page">
      <div className="es-card__head">
        <p className="hm-muted wp-lead">{t('admin.workplaces.lead', 'Stick a code at the workplace: the employee scans it and at once opens the right checklist, course or instruction.')}</p>
        <div className="hm-actions">
          <Button disabled={items.length === 0} onClick={() => setModal({ kind: 'print' })} type="button" variant="secondary">{t('admin.workplaces.printButton', 'Sheet for printing')}</Button>
          <Button onClick={() => setModal({ kind: 'edit', workplace: null })} type="button">{t('admin.workplaces.newButton', 'New code')}</Button>
        </div>
      </div>
      {notice ? <p className="rp-note rp-note--error" role="alert">{notice}</p> : null}
      {items.length === 0 ? (
        <section className="es-card">
          <h2>{t('admin.workplaces.emptyTitle', 'There are no workplace codes yet')}</h2>
          <p className="hm-muted">{t('admin.workplaces.emptyText', 'Create a code and stick it at the workplace.')}</p>
        </section>
      ) : (
        <ul className="wp-grid">
          {items.map((item) => (
            <li className="es-card wp-card" key={item.id}>
              <WorkplaceQr label={t('admin.workplaces.qrLabel', 'QR code: {{name}}', { name: item.name })} workplace={item} />
              <h2>{item.name}</h2>
              <small className="hm-muted">{item.departmentName ?? '—'}</small>
              <p className="wp-target">{kindLabel(t, item.kind)}: <b>{item.targetTitle ?? t('admin.workplaces.missing', 'The object was deleted')}</b></p>
              <div className="hm-actions">
                <Button onClick={() => setModal({ kind: 'scan', workplace: item })} type="button" variant="secondary">{t('admin.workplaces.checkScan', 'Check the scan')}</Button>
                <Button onClick={() => setModal({ kind: 'edit', workplace: item })} type="button" variant="ghost">{t('admin.workplaces.edit', 'Edit')}</Button>
                <Button aria-label={t('admin.workplaces.deleteLabel', 'Delete the code: {{name}}', { name: item.name })} onClick={() => setRemoving(item)} type="button" variant="ghost">{t('admin.workplaces.delete', 'Delete')}</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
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
    </div>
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
      <AdminPageHeader eyebrow={t('admin.workplaces.eyebrow', 'Workplaces')} subtitle={t('admin.workplaces.subtitle', 'Codes that open a checklist, a course or an instruction at the workplace.')} title={t('admin.workplaces.title', 'Workplace QR codes')} />
      <Content />
    </AdminPageLayout>
  );
}
