import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { listLoginEvents, type OrganizationLoginEvent } from '../../shared/api/security.js';
import { AdminCard } from '../../shared/adminPage.js';
import { formatDate } from '../../shared/formatDate.js';
import { StatusBadge } from '../../shared/ui.js';

const successOutcomes = new Set(['success', 'qr', 'badge']);
const pageSize = 10;

/** Stage 27.19: the sign-in journal of the whole organization: when, who (with the shortened address), on what device, and the result. */
export function LoginJournalCard({ organizationId }: { organizationId: string }) {
  const { t } = useTranslation();
  const [events, setEvents] = useState<OrganizationLoginEvent[] | null>(null);
  const [error, setError] = useState(false);
  const [shown, setShown] = useState(pageSize);

  useEffect(() => {
    listLoginEvents(organizationId, 100).then((result) => { setEvents(result.items); setError(false); }).catch(() => setError(true));
  }, [organizationId]);

  return (
    <AdminCard>
      <section aria-labelledby="journal-title" className="admin-form">
        <h2 id="journal-title">{t('security.journalTitle')}</h2>
        {error ? <p className="admin-form__error" role="alert">{t('security.journalLoadError')}</p> : null}
        {events && events.length === 0 ? <p role="status">{t('security.noEvents')}</p> : null}
        {events && events.length > 0 ? (
          <div aria-label={t('security.journalTitle')} className="admin-table-wrap" role="region" tabIndex={0}>
            <table className="rp-table sec-journal">
              <thead>
                <tr><th scope="col">{t('securityPage.when')}</th><th scope="col">{t('securityPage.who')}</th><th scope="col">{t('securityPage.device')}</th><th scope="col">{t('securityPage.result')}</th></tr>
              </thead>
              <tbody>
                {events.slice(0, shown).map((event) => (
                  <tr key={event.id}>
                    <td>{formatDate(event.createdAt, undefined, { dateStyle: 'short', timeStyle: 'short' })}</td>
                    <td>{event.userName || event.userEmail}{event.ipMasked ? <small className="rp-muted"><br />{event.ipMasked}</small> : null}</td>
                    <td>{event.deviceLabel ?? t('security.unknownDevice')}</td>
                    <td><StatusBadge tone={successOutcomes.has(event.outcome) ? 'success' : 'danger'}>{successOutcomes.has(event.outcome) ? t('securityPage.ok') : t('securityPage.refused')}</StatusBadge>
                      <small className="rp-muted"><br />{t(`security.outcome.${event.outcome}`, event.outcome)}</small></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        {events && shown < events.length ? <button className="admin-btn admin-btn--secondary" onClick={() => setShown((value) => value + pageSize)} type="button">{t('securityPage.more')}</button> : null}
      </section>
    </AdminCard>
  );
}
