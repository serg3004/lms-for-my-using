import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { listLoginEvents, type OrganizationLoginEvent } from '../../shared/api/security.js';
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
    <section aria-labelledby="journal-title" className="hd-card sx-card">
        <div className="sec-journal__head">
          <h2 id="journal-title">{t('security.journalTitle')}</h2>
          {events && shown < events.length ? <button className="sec-journal__more" onClick={() => setShown((value) => value + pageSize)} type="button">{t('securityPage.more')}</button> : null}
        </div>
        {error ? <p className="admin-form__error" role="alert">{t('security.journalLoadError')}</p> : null}
        {events && events.length === 0 ? <p role="status">{t('security.noEvents')}</p> : null}
        {events && events.length > 0 ? (
          <div aria-label={t('security.journalTitle')} className="sx-table" role="region" tabIndex={0}>
            <table className="sec-journal">
              <thead>
                <tr><th scope="col">{t('securityPage.when')}</th><th scope="col">{t('securityPage.who')}</th><th scope="col">{t('securityPage.device')}</th><th scope="col"><span className="rp-sr">{t('securityPage.result')}</span></th></tr>
              </thead>
              <tbody>
                {events.slice(0, shown).map((event) => (
                  <tr key={event.id}>
                    <td>{formatDate(event.createdAt, undefined, { dateStyle: 'short' })} {formatDate(event.createdAt, undefined, { timeStyle: 'short' })}</td>
                    <td>{event.userName || event.userEmail}{event.ipMasked ? <small className="rp-muted">{event.ipMasked}</small> : null}</td>
                    <td>{event.deviceLabel ?? t('security.unknownDevice')}</td>
                    <td title={t(`security.outcome.${event.outcome}`, event.outcome)}><StatusBadge tone={successOutcomes.has(event.outcome) ? 'success' : 'danger'}>{successOutcomes.has(event.outcome) ? t('securityPage.ok') : t('securityPage.refused')}</StatusBadge>
                      <span className="rp-sr">{t(`security.outcome.${event.outcome}`, event.outcome)}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
    </section>
  );
}
