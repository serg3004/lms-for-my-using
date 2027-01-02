import { useTranslation } from 'react-i18next';

import type { EscalationLogItem } from '../../shared/api/escalation.js';
import { formatDate } from '../../shared/formatDate.js';
import { useEscalationTexts } from './useEscalationTexts.js';

function logText(t: ReturnType<typeof useTranslation>['t'], item: EscalationLogItem): string {
  const { name = '', title = '', date = '', score } = item.data;
  return t(`admin.escalation.logText.${item.event}`, { defaultValue: item.event, name, title, date, score: score ?? 0 });
}

export function LogCard({ items, lang }: { items: EscalationLogItem[]; lang: string }) {
  const { t } = useTranslation();
  const texts = useEscalationTexts();
  return (
    <section aria-labelledby="es-log" className="lr-card">
      <div className="lr-ch"><h2 id="es-log">{t('admin.escalation.log', 'What was sent')}</h2></div>
      {items.length === 0 ? <div className="lr-cb"><p className="lr-empty">{t('admin.escalation.logEmpty', 'Nothing has been sent yet. Press «Check now».')}</p></div> : (
        <div aria-labelledby="es-log" className="nt-matrix-wrap" role="group" tabIndex={0}>
          <table className="lr-table es-table">
            <thead><tr>
              <th scope="col">{t('admin.escalation.logWhen', 'When')}</th>
              <th scope="col">{t('admin.escalation.logEvent', 'Event')}</th>
              <th scope="col">{t('admin.escalation.logTo', 'To')}</th>
              <th scope="col">{t('admin.escalation.logResult', 'Result')}</th>
            </tr></thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td>{formatDate(item.createdAt, lang, { dateStyle: 'medium', timeStyle: 'short' })}</td>
                  <td>{logText(t, item)}</td>
                  <td>{item.recipientName ?? '—'} <span className="hm-muted">({texts.channel(item.channel)})</span></td>
                  <td className="es-nowrap">
                    {t(`admin.escalation.status.${item.status}`, item.status)}
                    {item.reason ? <span className="hm-muted"> · {t(`admin.escalation.reason.${item.reason}`, item.reason)}</span> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
