import { useTranslation } from 'react-i18next';

import type { getOrgSnapshot, OrgSnapshotChange } from '../../shared/api/org-structure-admin.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { Button } from '../../shared/ui.js';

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

/** One saved structure: what has changed since, how it looked, and deleting it. */
export function SnapshotView({ snapshot, onRemove }: { snapshot: Awaited<ReturnType<typeof getOrgSnapshot>>; onRemove: (id: string) => void }) {
  const { t } = useTranslation();

  const changeText = (change: OrgSnapshotChange) => {
    if (change.kind === 'renamed') return `${change.from} → ${change.to}`;
    if (change.kind === 'moved') return t('admin.orgSnapshots.movedText', '{{name}}: {{from}} → {{to}}', { name: change.name, from: change.from ?? t('admin.orgSnapshots.topLevel', 'top level'), to: change.to ?? t('admin.orgSnapshots.topLevel', 'top level') });
    return change.name;
  };

  return (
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
      <div><Button size="sm" type="button" variant="secondary" onClick={() => onRemove(snapshot.id)}>{t('admin.orgSnapshots.delete', 'Delete snapshot')}</Button></div>
    </>
  );
}
