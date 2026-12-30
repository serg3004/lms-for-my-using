import { useTranslation } from 'react-i18next';

import { checkStructure, getSyncState, saveSyncState, type SyncState } from '../../shared/api/organizationWorkspace.js';
import { formatDate } from '../../shared/formatDate.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { SettingsToggle } from '../../shared/settingsParts.js';
import { Button } from '../../shared/ui.js';
import { useAsyncData } from '../../shared/useAsyncData.js';
import { CsvImportCard } from './CsvImportCard.js';
import { LinesImportCard } from './LinesImportCard.js';
import { useOrg } from './orgContext.js';

const SOURCES: SyncState['source'][] = ['hr', 'ad', 'c1', 'api'];
const SCHEDULES: SyncState['schedule'][] = ['hourly', 'daily', 'weekly'];
const FINDINGS = ['departmentsWithoutHead', 'peopleWithoutPosition', 'repeatedEmails', 'staleSignIns'] as const;

function Report({ report }: { report: NonNullable<SyncState['report']> }) {
  const { t } = useTranslation();
  return (
    <>
      <h3 className="og-sec">{t('org.sync.findings')}</h3>
      <ul className="og-people">
        {FINDINGS.map((key) => (
          <li key={key}>
            <span aria-hidden="true" className={`og-mark${report[key] ? ' og-mark--warn' : ''}`}><LineIcon name={report[key] ? 'alert' : 'check'} size={15} /></span>
            <div><b>{t(`org.sync.${key}`)}</b><small>{report[key] ? t('org.sync.pieces', { total: report[key] }) : t('org.sync.fine')}</small></div>
          </li>
        ))}
      </ul>
    </>
  );
}

function SyncCard() {
  const { t, i18n } = useTranslation();
  const { act } = useOrg();
  const { state, refresh } = useAsyncData(getSyncState, [], { unauthenticated: t('admin.sessionExpired', 'Your session expired. Sign in again.'), error: t('org.sync.loadError') });
  const sync = state.status === 'loaded' ? state.data : null;

  if (!sync) return <section className="hd-card"><p className="og-empty" role={state.status === 'loading' ? 'status' : 'alert'}>{state.status === 'loading' || state.status === 'loaded' ? t('org.loading') : state.message}</p></section>;
  const save = (change: Partial<SyncState>) => {
    const next = { source: sync.source, schedule: sync.schedule, enabled: sync.enabled, ...change };
    void act(() => saveSyncState({ source: next.source, schedule: next.schedule, enabled: next.enabled }), t('org.card.saved')).then(refresh);
  };

  return (
    <section className="hd-card">
      <header className="og-head"><div><h2>{t('org.sync.title')}</h2></div></header>
      <div className="og-body">
        <p className="rp-note">{t('org.sync.note')}</p>
        <label className="og-field">{t('org.sync.source')}
          <select onChange={(event) => save({ source: event.target.value as SyncState['source'] })} value={sync.source}>
            {SOURCES.map((source) => <option key={source} value={source}>{t(`org.sync.sources.${source}`)}</option>)}
          </select>
        </label>
        <label className="og-field">{t('org.sync.schedule')}
          <select onChange={(event) => save({ schedule: event.target.value as SyncState['schedule'] })} value={sync.schedule}>
            {SCHEDULES.map((schedule) => <option key={schedule} value={schedule}>{t(`org.sync.schedules.${schedule}`)}</option>)}
          </select>
        </label>
        <SettingsToggle checked={sync.enabled} hint={t('org.sync.autoHint')} id="org-sync-auto" label={t('org.sync.auto')} onChange={(enabled) => save({ enabled })} />
        <div><Button onClick={() => { void act(checkStructure, t('org.sync.checked')).then(refresh); }} type="button"><LineIcon name="refresh" size={16} />{t('org.sync.checkNow')}</Button></div>
        {sync.lastCheckedAt ? <p className="og-muted">{t('org.sync.last', { date: formatDate(sync.lastCheckedAt, i18n.resolvedLanguage, { dateStyle: 'medium', timeStyle: 'short' }) })}</p> : null}
        {sync.report ? <Report report={sync.report} /> : null}
      </div>
    </section>
  );
}

/** «Импорт и синхронизация»: the check of the data by a schedule and the ways to bring a structure in. */
export function SyncTab({ onImported }: { onImported: () => void }) {
  return (
    <div className="og-stack">
      <div className="og-split og-split--even">
        <SyncCard />
        <LinesImportCard onImported={onImported} />
      </div>
      <CsvImportCard onImported={onImported} />
    </div>
  );
}
