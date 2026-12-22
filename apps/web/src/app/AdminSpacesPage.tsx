import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { EditSpaceDialog, NewSpaceDialog } from '../features/spaces/SpaceDialogs.js';
import { AdminPageHeader, AdminPageLayout, type AdminNavItem } from '../shared/adminPage.js';
import { archiveSpace, listSpaces, restoreSpace, SPACE_COLORS, switchSpace, type Space } from '../shared/api/accounts.js';
import { Button, ConfirmDialog, PageState } from '../shared/ui.js';
import { useAsyncData } from '../shared/useAsyncData.js';

type Modal = { kind: 'new' } | { kind: 'edit'; id: string } | null;

function Content() {
  const { t } = useTranslation();
  const spaces = useAsyncData((signal) => listSpaces(signal), [], {
    unauthenticated: t('admin.sessionExpired', 'Your session expired. Sign in again.'),
    error: t('spaces.loadError'),
  });
  const [modal, setModal] = useState<Modal>(null);
  const [archiving, setArchiving] = useState<Space | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [entering, setEntering] = useState<string | null>(null);

  async function enter(space: Space) {
    setEntering(space.id);
    setNotice(null);
    try {
      await switchSpace(space.id);
      window.location.assign('/admin');
    } catch {
      setEntering(null);
      setNotice(t('spaces.switchError'));
    }
  }

  async function archive() {
    if (!archiving) return;
    const target = archiving;
    setArchiving(null);
    try {
      await archiveSpace(target.id);
      setNotice(null);
      await spaces.refresh();
    } catch {
      setNotice(t('spaces.archiveError'));
    }
  }

  async function restore(space: Space) {
    try {
      await restoreSpace(space.id);
      setNotice(null);
      await spaces.refresh();
    } catch {
      setNotice(t('spaces.restoreError'));
    }
  }

  if (spaces.state.status === 'loading') return <PageState message={t('spaces.loading')} variant="loading" />;
  if (spaces.state.status !== 'loaded') return <PageState message={spaces.state.status === 'notFound' ? '' : spaces.state.message} title={t('spaces.title')} variant="error" />;
  const data = spaces.state.data;
  const editing = modal?.kind === 'edit' ? data.spaces.find((space) => space.id === modal.id) ?? null : null;

  return (
    <div className="es-page">
      <section className="es-card">
        <div className="es-card__head">
          <div>
            <h2>{t('spaces.ownerTitle')}</h2>
            <p className="hm-muted">{data.owner ? `${data.owner.name} · ${data.owner.email}` : '—'}</p>
            <p className="hm-muted">{data.isOwner ? t('spaces.ownerText') : t('spaces.onlyYours')}</p>
          </div>
          {data.isOwner ? <Button disabled={!data.canCreate} onClick={() => setModal({ kind: 'new' })} type="button">{t('spaces.newButton')}</Button> : null}
        </div>
      </section>
      {notice ? <p className="rp-note rp-note--error" role="alert">{notice}</p> : null}
      <ul className="wp-grid">
        {data.spaces.map((space) => (
          <li className="es-card wp-card" key={space.id}>
            <h2><span aria-hidden="true" style={{ color: space.color }}>● </span>{space.name}</h2>
            <small className="hm-muted">{space.current ? t('spaces.current') : space.archived ? t('spaces.archived') : ''}</small>
            <p className="wp-target">{t('spaces.users')}: <b>{space.users}</b> · {t('spaces.courses')}: <b>{space.courses}</b></p>
            <p className="wp-target">{t('spaces.admins')}: {space.admins.slice(0, 3).map((admin) => admin.name).join(', ') || '—'}{space.admins.length > 3 ? ` ${t('spaces.more', { n: space.admins.length - 3 })}` : ''}</p>
            {data.isOwner ? (
              <div className="hm-actions">
                {space.archived ? (
                  <Button onClick={() => void restore(space)} type="button" variant="secondary">{t('spaces.restore')}</Button>
                ) : (
                  <>
                    {space.current ? null : <Button disabled={entering !== null} onClick={() => void enter(space)} type="button" variant="secondary">{entering === space.id ? t('spaces.entering') : t('spaces.enter')}</Button>}
                    <Button onClick={() => setModal({ kind: 'edit', id: space.id })} type="button" variant="ghost">{t('spaces.manage')}</Button>
                    {space.current ? null : <Button onClick={() => setArchiving(space)} type="button" variant="ghost">{t('spaces.archive')}</Button>}
                  </>
                )}
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      {modal?.kind === 'new' ? <NewSpaceDialog nextColor={SPACE_COLORS[data.spaces.length % SPACE_COLORS.length]!} onClose={() => setModal(null)} onCreated={() => { setModal(null); void spaces.refresh(); }} /> : null}
      {editing ? <EditSpaceDialog onChanged={() => { void spaces.refresh(); }} onClose={() => setModal(null)} space={editing} /> : null}
      <ConfirmDialog
        cancelLabel={t('common.cancel', 'Cancel')}
        confirmLabel={t('spaces.archiveDialog.confirm')}
        danger
        message={t('spaces.archiveDialog.message', { name: archiving?.name ?? '' })}
        onCancel={() => setArchiving(null)}
        onConfirm={() => { void archive(); }}
        open={archiving !== null}
        title={t('spaces.archiveDialog.title')}
      />
    </div>
  );
}

export function AdminSpacesPage(): ReactNode {
  const { t } = useTranslation();
  const navItems: AdminNavItem[] = [
    { label: t('admin.navLink', 'Admin'), href: '/admin' },
    { label: t('spaces.title'), href: '/admin/spaces', isCurrent: true },
  ];
  return (
    <AdminPageLayout brandLabel={t('admin.navLink', 'Admin')} navItems={navItems} sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')}>
      <AdminPageHeader eyebrow={t('spaces.eyebrow')} subtitle={t('spaces.subtitle')} title={t('spaces.title')} />
      <Content />
    </AdminPageLayout>
  );
}
