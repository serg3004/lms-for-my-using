import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  createOrgSnapshot,
  deleteOrgSnapshot,
  getOrgSnapshot,
  listOrgSnapshots,
  type OrgSnapshotChange,
} from '../../shared/api/org-structure-admin.js';
import { formatDate } from '../../shared/formatDate.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { Button } from '../../shared/ui.js';
import { useAsyncData } from '../../shared/useAsyncData.js';

type SnapshotTree = { id: string; name: string; parentId: string | null }[];

function TreeLines({ tree, parentId = null, depth = 0 }: { tree: SnapshotTree; parentId?: string | null; depth?: number }) {
  return (
    <>
      {tree.filter((item) => (item.parentId ?? null) === parentId).map((item) => (
        <div key={item.id}>
          <div style={{ paddingInlineStart: `${depth * 18}px` }}>{item.name}</div>
          <TreeLines tree={tree} parentId={item.id} depth={depth + 1} />
        </div>
      ))}
    </>
  );
}

/** Stage 27.8: save the department tree under a name and compare it with the live structure later. */
export function OrgSnapshotsCard() {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const [selected, setSelected] = useState<string>('');
  const [name, setName] = useState('');
  const [message, setMessage] = useState<string | null>(null);

  const list = useAsyncData(() => listOrgSnapshots(), [], {
    unauthenticated: t('admin.orgSnapshots.sessionExpired', 'Your session expired. Sign in again.'),
    error: t('admin.orgSnapshots.loadError', 'Unable to load saved structures.'),
  });
  const items = list.state.status === 'loaded' ? list.state.data : [];
  const chosen = selected || items[0]?.id || '';
  const detail = useAsyncData(() => (chosen ? getOrgSnapshot(chosen) : Promise.resolve(null)), [chosen], {
    unauthenticated: t('admin.orgSnapshots.sessionExpired', 'Your session expired. Sign in again.'),
    error: t('admin.orgSnapshots.loadError', 'Unable to load saved structures.'),
  });
  const snapshot = detail.state.status === 'loaded' ? detail.state.data : null;

  async function save() {
    const trimmed = name.trim() || t('admin.orgSnapshots.defaultName', { date: formatDate(new Date().toISOString(), locale), defaultValue: 'Snapshot {{date}}' });
    try {
      const created = await createOrgSnapshot(trimmed);
      setName('');
      setSelected(created.id);
      setMessage(null);
      await list.reload();
    } catch {
      setMessage(t('admin.orgSnapshots.saveError', 'The snapshot was not saved. At most 30 are kept: delete an old one.'));
    }
  }

  async function remove(id: string) {
    await deleteOrgSnapshot(id);
    setSelected('');
    await list.reload();
  }

  const changeText = (change: OrgSnapshotChange) => {
    if (change.kind === 'renamed') return `${change.from} → ${change.to}`;
    if (change.kind === 'moved') return t('admin.orgSnapshots.movedText', '{{name}}: {{from}} → {{to}}', { name: change.name, from: change.from ?? t('admin.orgSnapshots.topLevel', 'top level'), to: change.to ?? t('admin.orgSnapshots.topLevel', 'top level') });
    return change.name;
  };

  return (
    <section className="hd-card">
      <header className="og-head">
        <div><h2>{t('admin.orgSnapshots.title', 'Structure on a date')}</h2><small>{t('admin.orgSnapshots.subtitle', 'Save the department tree and see later what has changed.')}</small></div>
        <Button onClick={() => { void save(); }} size="sm" type="button" variant="secondary"><LineIcon name="save" size={15} />{t('admin.orgSnapshots.save', 'Save snapshot')}</Button>
      </header>
      <div className="og-body">
        <input className="og-in" value={name} maxLength={120} placeholder={t('admin.orgSnapshots.namePlaceholder', 'For example, before the reorganisation')} aria-label={t('admin.orgSnapshots.nameLabel', 'Snapshot name')} onChange={(event) => setName(event.target.value)} />
        {message ? <p className="rp-note rp-note--error" role="alert">{message}</p> : null}
        {items.length === 0 ? (
          <p className="og-muted">{t('admin.orgSnapshots.empty', 'No snapshots yet. Save the current structure to compare it later.')}</p>
        ) : (
          <label className="og-field">
            {t('admin.orgSnapshots.choose', 'Snapshot')}
            <select value={chosen} onChange={(event) => setSelected(event.target.value)}>
              {items.map((item) => <option key={item.id} value={item.id}>{item.name} · {formatDate(item.createdAt, locale)}</option>)}
            </select>
          </label>
        )}
        {snapshot ? (
          <>
            <h3 className="og-sec">{t('admin.orgSnapshots.changes', 'What has changed since')}</h3>
            {snapshot.changes.length === 0 ? (
              <p className="og-muted">{t('admin.orgSnapshots.unchanged', 'The structure has not changed.')}</p>
            ) : (
              <ul className="og-people">
                {snapshot.changes.map((change, index) => (
                  <li key={`${change.departmentId}-${change.kind}-${index}`} data-kind={change.kind}>
                    <span aria-hidden="true" className={`og-mark${change.kind === 'removed' ? ' og-mark--bad' : change.kind === 'added' ? '' : ' og-mark--warn'}`}><LineIcon name={change.kind === 'removed' ? 'x' : change.kind === 'added' ? 'plus' : 'pen'} size={15} /></span>
                    <div><b>{t(`admin.orgSnapshots.kind.${change.kind}`, change.kind)}</b><small>{changeText(change)}</small></div>
                  </li>
                ))}
              </ul>
            )}
            <h3 className="og-sec">{t('admin.orgSnapshots.looked', 'How it looked')}</h3>
            <div className="og-scroll"><TreeLines tree={snapshot.tree} /></div>
            <div><Button size="sm" type="button" variant="secondary" onClick={() => void remove(snapshot.id)}>{t('admin.orgSnapshots.delete', 'Delete snapshot')}</Button></div>
          </>
        ) : null}
      </div>
    </section>
  );
}
