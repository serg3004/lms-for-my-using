import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { EditSpaceDialog, NewSpaceDialog } from '../features/spaces/SpaceDialogs.js';
import { AdminPageHeader, AdminPageLayout, type AdminNavItem } from '../shared/adminPage.js';
import { archiveSpace, listSpaces, restoreSpace, SPACE_COLORS, switchSpace, type Space } from '../shared/api/accounts.js';
import { isAddressRefused } from '../shared/apiErrorFeedback.js';
import { LineIcon } from '../shared/lineIcons.js';
import { Avatar, Button, PageState } from '../shared/ui.js';
import { ConfirmDialog } from '../shared/ConfirmDialog.js';
import { useAsyncData } from '../shared/useAsyncData.js';

/** White text on a dark space colour, dark text on a light one, so the head of a card is always readable. */
function inkFor(color: string): '#fff' | '#172033' {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.3 ? '#172033' : '#fff';
}

type Modal = { kind: 'new' } | { kind: 'edit'; id: string } | null;

/** The top bar sends here when a space refuses this network address. */
function useRefusedAddressNotice(setNotice: (text: string) => void) {
  const { t } = useTranslation();
  const refused = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('refused') === 'address';
  useEffect(() => { if (refused) setNotice(t('securityPage.ipNotAllowed')); }, [refused, setNotice, t]);
}

/** The coloured top of a card: the first letter and whether this space is the open one or archived. */
function CardHead({ space }: { space: Space }) {
  const { t } = useTranslation();
  const ink = inkFor(space.color);
  return (
    <div className={ink === '#fff' ? 'sp-card__head' : 'sp-card__head sp-card__head--light'} style={{ background: space.color, color: ink }}>
      <b aria-hidden="true">{space.name.slice(0, 1).toUpperCase()}</b>
      {space.current ? <span className="sp-card__chip"><LineIcon name="check" size={13} />{t('spaces.here')}</span> : space.archived ? <span className="sp-card__chip">{t('spaces.archived')}</span> : null}
    </div>
  );
}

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
  const opensNew = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('new') === '1';
  useEffect(() => { if (opensNew) setModal({ kind: 'new' }); }, [opensNew]);
  useRefusedAddressNotice(setNotice);

  async function enter(space: Space) {
    setEntering(space.id);
    setNotice(null);
    try {
      await switchSpace(space.id);
      window.location.assign('/admin');
    } catch (error) {
      setEntering(null);
      setNotice(t(isAddressRefused(error) ? 'securityPage.ipNotAllowed' : 'spaces.switchError'));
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
          <li className={`sp-card${space.current ? ' sp-card--current' : ''}${space.archived ? ' sp-card--archived' : ''}`} key={space.id}>
            <CardHead space={space} />
            <div className="sp-card__body">
              <h2>{space.name}</h2>
              <dl className="sp-stats">
                <div><dd>{space.users}</dd><dt>{t('spaces.users')}</dt></div>
                <div><dd>{space.courses}</dd><dt>{t('spaces.courses')}</dt></div>
                <div><dd>{space.assignments}</dd><dt>{t('spaces.assignments')}</dt></div>
              </dl>
              <p className="sp-card__label">{t('spaces.admins')}</p>
              {space.admins.length ? space.admins.slice(0, 2).map((admin) => <p className="sp-admin" key={admin.id}><Avatar decorative firstName={admin.name.split(' ')[0] ?? ''} lastName={admin.name.split(' ')[1]} size="sm" />{admin.name}</p>) : <p className="sp-admin">—</p>}
              {space.admins.length > 2 ? <p className="hm-muted">{t('spaces.more', { n: space.admins.length - 2 })}</p> : null}
              <div className="sp-card__actions">
                {space.archived ? (
                  data.isOwner ? <Button onClick={() => void restore(space)} type="button" variant="secondary">{t('spaces.restore')}</Button> : null
                ) : (
                  <>
                    <Button disabled={space.current || entering !== null} onClick={() => void enter(space)} type="button" variant="secondary">{entering === space.id ? t('spaces.entering') : space.current ? t('spaces.opened') : t('spaces.enter')}</Button>
                    {data.isOwner ? <Button onClick={() => setModal({ kind: 'edit', id: space.id })} type="button" variant="secondary"><LineIcon name="edit" size={15} /> {t('spaces.manage')}</Button> : null}
                  </>
                )}
              </div>
              {data.isOwner && !space.current && !space.archived ? <button className="sp-card__archive" onClick={() => setArchiving(space)} type="button">{t('spaces.archive')}</button> : null}
            </div>
          </li>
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
