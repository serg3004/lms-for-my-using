import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { CHANNEL_KEYS, getNotificationPreferences, saveNotificationPreferences, type ChannelKey, type PreferenceMatrix } from '../../shared/api/escalation.js';
import { LineIcon } from '../../shared/lineIcons.js';

const COLUMNS = ['assigned', 'due', 'result'] as const;
const CHANNEL_FALLBACK: Record<ChannelKey, string> = { mail: 'Email', tg: 'Telegram', wa: 'WhatsApp', sms: 'SMS', app: 'In the app' };
const COLUMN_FALLBACK: Record<(typeof COLUMNS)[number], string> = { assigned: 'Course assigned', due: 'Deadline near', result: 'Result of a check' };

/** The switches: a channel in every row, a kind of notice in every column. */
function ChannelTable({ matrix, onToggle }: { matrix: PreferenceMatrix; onToggle: (channel: ChannelKey, index: number) => void }) {
  const { t } = useTranslation();
  const channelName = (channel: ChannelKey) => t(`admin.notifications.channel.${channel}`, CHANNEL_FALLBACK[channel]);
  const columnName = (column: (typeof COLUMNS)[number]) => t(`admin.notifications.column.${column}`, COLUMN_FALLBACK[column]);
  return (
    <div className="nt-matrix-wrap">
      <table className="lr-table nt-matrix">
        <thead>
          <tr>
            <td />
            {COLUMNS.map((column) => <th key={column} scope="col">{columnName(column)}</th>)}
          </tr>
        </thead>
        <tbody>
          {CHANNEL_KEYS.map((channel) => (
            <tr key={channel}>
              <th scope="row">{channelName(channel)}</th>
              {COLUMNS.map((column, index) => (
                <td key={column}>
                  <label className="nt-sw">
                    <input
                      aria-label={t('admin.notifications.switchLabel', '{{channel}}, {{kind}}', { channel: channelName(channel), kind: columnName(column) })}
                      checked={matrix[channel][index] === 1}
                      className="admin-switch"
                      onChange={() => onToggle(channel, index)}
                      role="switch"
                      type="checkbox"
                    />
                  </label>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The channels of the signed-in person: on the screen of notices and in the profile (stage 28.10). */
export function ChannelsCard() {
  const { t } = useTranslation();
  const [matrix, setMatrix] = useState<PreferenceMatrix | null>(null);
  const [failed, setFailed] = useState<'load' | 'save' | null>(null);
  const [hint, setHint] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    getNotificationPreferences(controller.signal).then(setMatrix).catch(() => { if (!controller.signal.aborted) setFailed('load'); });
    return () => controller.abort();
  }, []);

  async function toggle(channel: ChannelKey, column: number) {
    if (!matrix) return;
    const row = [...matrix[channel]] as [number, number, number];
    row[column] = row[column] ? 0 : 1;
    const next = { ...matrix, [channel]: row };
    setMatrix(next);
    setFailed(null);
    try {
      setMatrix(await saveNotificationPreferences(next));
    } catch {
      setMatrix(matrix);
      setFailed('save');
    }
  }

  return (
    <section aria-labelledby="nt-channels" className="lr-card">
      <div className="lr-ch">
        <h2 id="nt-channels">{t('admin.notifications.channels', 'Channels')}</h2>
        <span className="lr-sp" />
        <button aria-controls="nt-hint" aria-expanded={hint} aria-label={t('admin.notifications.channelsAbout', 'How the channels work')} className="nt-about" onClick={() => setHint((open) => !open)} type="button"><LineIcon name="info" size={18} /></button>
      </div>
      <p className="hm-muted nt-hint" hidden={!hint} id="nt-hint">{t('admin.notifications.channelsHint', 'Your choice is used when the system sends you a notice. WhatsApp and SMS are saved, but are not sent yet: the gateways are not connected.')}</p>
      <div className="nt-matrix-body">
        {failed === 'load' ? <p role="alert">{t('admin.notifications.channelsLoadError', 'Unable to load the channels.')}</p> : null}
        {matrix ? (
          <ChannelTable matrix={matrix} onToggle={(channel, index) => { void toggle(channel, index); }} />
        ) : failed ? null : <p className="hm-muted" role="status">{t('admin.notifications.loading', 'Loading...')}</p>}
        {failed === 'save' ? <p role="alert">{t('admin.notifications.channelsSaveError', 'Unable to save the choice. Try again.')}</p> : null}
      </div>
    </section>
  );
}
