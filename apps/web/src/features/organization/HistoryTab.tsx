import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { getTransfers, type Transfer } from '../../shared/api/organizationWorkspace.js';
import { listOrgStructureHistory, ORG_STRUCTURE_HISTORY_PAGE_SIZE } from '../../shared/api/org-structure-admin.js';
import { formatDate } from '../../shared/formatDate.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { Button, Pagination } from '../../shared/ui.js';
import { useAsyncData } from '../../shared/useAsyncData.js';
import { OrgSnapshotsCard } from '../org-snapshots/OrgSnapshotsCard.js';
import { departmentPath, personName } from './model.js';
import { useOrg } from './orgContext.js';

const WHEN: Intl.DateTimeFormatOptions = { dateStyle: 'medium', timeStyle: 'short' };

/** Who was moved between departments, when and why. */
function Transfers({ revision }: { revision: number }) {
  const { t, i18n } = useTranslation();
  const { index, openTransfer } = useOrg();
  const { state } = useAsyncData<Transfer[]>(getTransfers, [revision], { unauthenticated: t('admin.sessionExpired', 'Your session expired. Sign in again.'), error: t('org.history.loadError') });
  const rows = state.status === 'loaded' ? state.data : [];
  const place = (id: string | null) => (id ? departmentPath(index, id) || '—' : '—');

  return (
    <section className="hd-card">
      <header className="og-head">
        <div><h2>{t('org.history.transfers')}</h2></div>
        <Button onClick={() => openTransfer()} size="sm" type="button"><LineIcon name="plus" size={15} />{t('org.history.move')}</Button>
      </header>
      {state.status === 'loaded' && rows.length === 0 ? <p className="og-empty">{t('org.history.none')}</p> : null}
      {state.status !== 'loaded' && state.status !== 'loading' ? <p className="og-empty" role="alert">{state.message}</p> : null}
      {rows.length ? (
        <div aria-label={t('org.history.transfers')} className="admin-table-wrap" role="region" tabIndex={0}>
          <table className="rp-table">
            <thead><tr><th>{t('org.history.when')}</th><th>{t('org.history.who')}</th><th>{t('org.history.path')}</th><th>{t('org.history.reason')}</th></tr></thead>
            <tbody>
              {rows.map((row) => {
                const person = index.personById.get(row.userId);
                return (
                  <tr key={row.id}>
                    <td>{formatDate(row.at, i18n.resolvedLanguage, WHEN)}</td>
                    <td>{person ? personName(person) : '—'}</td>
                    <td>{place(row.fromId)} → {place(row.toId)}</td>
                    <td>{row.note ?? '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}

/** Every change of the structure, including imports. */
function Changes() {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(1);
  const { state } = useAsyncData(async () => (open ? listOrgStructureHistory(page) : null), [open, page], { unauthenticated: t('admin.sessionExpired', 'Your session expired. Sign in again.'), error: t('admin.orgTools.history.loadError', 'Unable to load organization history.') });
  const data = state.status === 'loaded' ? state.data : null;

  return (
    <details className="og-more hd-card og-pad" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>{t('admin.orgTools.historyTitle', 'Change history')}</summary>
      {data && data.items.length === 0 ? <p className="og-muted">{t('admin.orgTools.history.empty', 'No history events yet.')}</p> : null}
      {data && data.items.length ? (
        <>
          <ul className="og-people">
            {data.items.map((item) => (
              <li key={item.id}>
                <div>
                  <b>{t(`admin.orgTools.history.events.${item.eventType}`, item.eventType)}</b>
                  <small>{formatDate(item.createdAt, i18n.resolvedLanguage, WHEN)} · {item.actorName ?? t('admin.orgTools.history.systemActor', 'System')}</small>
                </div>
              </li>
            ))}
          </ul>
          <Pagination label={t('admin.orgTools.history.paginationLabel', 'History pages')} nextLabel={t('admin.orgTools.history.next', 'Next →')} onPage={setPage} page={data.page} pageSize={ORG_STRUCTURE_HISTORY_PAGE_SIZE} prevLabel={t('admin.orgTools.history.prev', '← Prev')} total={data.total} />
        </>
      ) : null}
    </details>
  );
}

/** «История»: transfers of people and the structure as it was on a date. */
export function HistoryTab({ revision }: { revision: number }) {
  return (
    <div className="og-stack">
      <div className="og-split og-split--even">
        <Transfers revision={revision} />
        <OrgSnapshotsCard />
      </div>
      <Changes />
    </div>
  );
}
