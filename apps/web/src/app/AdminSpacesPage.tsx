import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { SpaceCard } from '../features/spaces/SpaceCard.js';
import { EditSpaceDialog, NewSpaceDialog } from '../features/spaces/SpaceDialogs.js';
import { useSpaceActions } from '../features/spaces/useSpaceActions.js';
import { AdminPageHeader, AdminPageLayout, type AdminNavItem } from '../shared/adminPage.js';
import { listSpaces, SPACE_COLORS } from '../shared/api/accounts.js';
import { LineIcon } from '../shared/lineIcons.js';
import { Button, PageState } from '../shared/ui.js';
import { ConfirmDialog } from '../shared/ConfirmDialog.js';
import { useAsyncData } from '../shared/useAsyncData.js';

type Modal = { kind: 'new' } | { kind: 'edit'; id: string } | null;

/** The top bar sends here when a space refuses this network address. */
function useRefusedAddressNotice(setNotice: (text: string) => void) {
  const { t } = useTranslation();
  const refused = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('refused') === 'address';
  useEffect(() => { if (refused) setNotice(t('securityPage.ipNotAllowed')); }, [refused, setNotice, t]);
}

function Content() {
  const { t } = useTranslation();
  const spaces = useAsyncData((signal) => listSpaces(signal), [], {
    unauthenticated: t('admin.sessionExpired', 'Your session expired. Sign in again.'),
    error: t('spaces.loadError'),
  });
  const [modal, setModal] = useState<Modal>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const opensNew = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('new') === '1';
  useEffect(() => { if (opensNew) setModal({ kind: 'new' }); }, [opensNew]);
  useRefusedAddressNotice(setNotice);
  const { archiving, setArchiving, entering, enter, archive, restore } = useSpaceActions(setNotice, () => spaces.refresh());

  if (spaces.state.status === 'loading') return <><AdminPageHeader eyebrow={t('spaces.eyebrow')} subtitle={t('spaces.subtitle')} title={t('spaces.title')} /><PageState message={t('spaces.loading')} variant="loading" /></>;
  if (spaces.state.status !== 'loaded') return <><AdminPageHeader eyebrow={t('spaces.eyebrow')} subtitle={t('spaces.subtitle')} title={t('spaces.title')} /><PageState message={spaces.state.status === 'notFound' ? '' : spaces.state.message} title={t('spaces.title')} variant="error" /></>;
  const data = spaces.state.data;
  const editing = modal?.kind === 'edit' ? data.spaces.find((space) => space.id === modal.id) ?? null : null;

  return (
    <div className="es-page">
      <AdminPageHeader eyebrow={t('spaces.eyebrow')} primary={data.isOwner ? <Button disabled={!data.canCreate} onClick={() => setModal({ kind: 'new' })} type="button"><LineIcon name="plus" size={16} /> {t('spaces.newButton')}</Button> : undefined} subtitle={t('spaces.subtitle')} title={t('spaces.title')} />
      <p className="sp-info"><LineIcon name="bot" size={16} />{data.isOwner ? t('spaces.ownerLine') : t('spaces.onlyYours')}</p>
      {notice ? <p className="rp-note rp-note--error" role="alert">{notice}</p> : null}
      <ul className="sp-grid">
        {data.spaces.map((space) => (
          <SpaceCard
            entering={entering} isOwner={data.isOwner} key={space.id} onArchive={() => setArchiving(space)} onEnter={() => void enter(space)}
            onManage={() => setModal({ kind: 'edit', id: space.id })} onRestore={() => void restore(space)} space={space} />
        ))}
        {data.isOwner && data.canCreate ? (
          <li className="sp-tile"><button onClick={() => setModal({ kind: 'new' })} type="button"><LineIcon name="plus" size={24} /><b>{t('spaces.tile.title')}</b><small>{t('spaces.tile.text')}</small></button></li>
        ) : null}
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
      <Content />
    </AdminPageLayout>
  );
}
