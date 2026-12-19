import { useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { AdminPageHeader, AdminPageLayout, type AdminNavItem } from '../shared/adminPage.js';
import {
  disableBiAccess, enableBiAccess, getBiAccess, getBiFile, getBiSummary,
  type BiAccess, type BiDatasetKey, type BiSummary,
} from '../shared/api/adminHome.js';
import { downloadCsvFile } from '../shared/downloadCsv.js';
import { formatNullableDate } from '../shared/formatDate.js';
import { Button, PageState, StatCard } from '../shared/ui.js';
import { useAsyncData } from '../shared/useAsyncData.js';

const DATASETS: readonly BiDatasetKey[] = ['learning', 'checks', 'structure', 'summary'];
const API_PATH = '/api/v1/bi/export';

function Tiles({ tiles }: { tiles: BiSummary['tiles'] }) {
  const { t } = useTranslation();
  const none = '—';
  return (
    <div className="rp-tiles">
      <StatCard label={t('admin.bi.tile.completion', 'Training completion')} value={`${tiles.completion}%`} />
      <StatCard label={t('admin.bi.tile.overdue', 'Overdue assignments')} value={tiles.overdue} />
      <StatCard label={t('admin.bi.tile.checksClean', 'Checks without remarks')} value={tiles.checksClean === null ? none : `${tiles.checksClean}%`} />
      <StatCard label={t('admin.bi.tile.violations', 'Violations in checks')} value={tiles.checksViolations} />
      <StatCard label={t('admin.bi.tile.readings', 'Longread readings')} value={tiles.readings} />
      <StatCard label={t('admin.bi.tile.certificates', 'Certificates')} value={tiles.certificates} />
      <StatCard label={t('admin.bi.tile.employees', 'Employees')} value={tiles.employees} />
    </div>
  );
}

function ApiAccess() {
  const { t, i18n } = useTranslation();
  const { state, refresh } = useAsyncData<BiAccess>((signal) => getBiAccess(signal), [], {
    unauthenticated: t('admin.sessionExpired', 'Your session expired. Sign in again.'),
    error: t('admin.bi.access.loadError', 'Unable to read the state of the key.'),
  });
  const [key, setKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<boolean | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const access = state.status === 'loaded' ? state.data : null;

  async function toggle(on: boolean) {
    setBusy(true);
    setPending(on);
    setMessage(null);
    try {
      if (on) setKey((await enableBiAccess()).key);
      else { await disableBiAccess(); setKey(null); }
      await refresh();
    } catch {
      setMessage(t('admin.bi.access.error', 'Unable to change the access. Try again later.'));
    } finally {
      setBusy(false);
      setPending(null);
    }
  }

  function copy() {
    field.current?.select();
    void navigator.clipboard?.writeText(key ?? '').then(() => setMessage(t('admin.bi.access.copied', 'The key is copied.'))).catch(() => undefined);
  }

  const lang = i18n.resolvedLanguage ?? i18n.language ?? 'en';
  return (
    <div className="bi-access">
      <label className="bi-switch">
        <input checked={pending ?? access?.enabled ?? false} disabled={busy || !access} onChange={(event) => { void toggle(event.target.checked); }} role="switch" type="checkbox" />
        <span>{t('admin.bi.access.switch', 'Access by API')}</span>
      </label>
      <p className="hm-muted">{t('admin.bi.access.hint', 'A read-only key for Power BI, Excel or Metabase. The key opens only these four data sets of your organization.')}</p>
      {state.status === 'error' && <p role="alert">{state.message}</p>}
      {key && (
        <div className="bi-key" role="status">
          <p><b>{t('admin.bi.access.once', 'Copy the key now: it is shown only once.')}</b></p>
          <input aria-label={t('admin.bi.access.keyLabel', 'Key')} className="bi-key__field" onFocus={(event) => event.currentTarget.select()} readOnly ref={field} value={key} />
          <Button onClick={copy} size="sm" type="button" variant="secondary">{t('admin.bi.access.copy', 'Copy')}</Button>
        </div>
      )}
      {access?.enabled && (
        <p className="hm-muted">
          {t('admin.bi.access.state', 'The key ends with …{{hint}}.', { hint: access.hint ?? '' })}{' '}
          {access.lastUsedAt ? t('admin.bi.access.used', 'Last used: {{date}}.', { date: formatNullableDate(access.lastUsedAt, '—', lang) }) : t('admin.bi.access.unused', 'It has not been used yet.')}
        </p>
      )}
      {access?.enabled && (
        <p className="hm-muted">
          {t('admin.bi.access.usage', 'Send the header Authorization: Bearer <key> to')}{' '}
          <code>{`${window.location.origin}${API_PATH}/learning?format=csv`}</code>
          {' '}({DATASETS.join(', ')}; format=json|csv)
        </p>
      )}
      {message && <p className="hm-muted" role="status">{message}</p>}
    </div>
  );
}

function BiContent() {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? i18n.language ?? 'en').slice(0, 2);
  const { state } = useAsyncData<BiSummary>((signal) => getBiSummary(signal), [], {
    unauthenticated: t('admin.sessionExpired', 'Your session expired. Sign in again.'),
    error: t('admin.bi.loadError', 'Unable to build the dashboard. Try again later.'),
  });
  const [busy, setBusy] = useState<BiDatasetKey | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  async function download(dataset: BiDatasetKey) {
    setBusy(dataset);
    setProblem(null);
    try {
      const file = await getBiFile(dataset, lang);
      downloadCsvFile(file.filename, file.csv);
    } catch {
      setProblem(t('admin.bi.exportError', 'Unable to make the file. Try again later.'));
    } finally {
      setBusy(null);
    }
  }

  if (state.status === 'loading') return <PageState message={t('admin.bi.loading', 'Building the dashboard...')} variant="loading" />;
  if (state.status !== 'loaded') return <PageState message={state.status === 'notFound' ? '' : state.message} title={t('admin.bi.title', 'Unified dashboard')} variant="error" />;
  const { tiles, departments, truncated } = state.data;

  return (
    <div className="rp-page">
      {truncated && <p className="rp-note" role="status">{t('admin.reportsPage.truncated', 'There is too much data: only the first 5000 records are counted. Narrow the period or add a filter.')}</p>}
      <Tiles tiles={tiles} />
      <div className="rp-grid">
        <section aria-labelledby="bi-departments" className="rp-panel">
          <h2 id="bi-departments">{t('admin.bi.departments', 'Completion by department')}</h2>
          {departments.length === 0 ? <p className="hm-muted">{t('admin.bi.noDepartments', 'No data yet.')}</p> : (
            <ul className="rp-bars">
              {departments.map((item) => (
                <li key={item.id}>
                  <span>{item.name}</span>
                  <span aria-hidden="true" className="rp-bars__track"><span className="rp-bars__fill" style={{ width: `${item.percent}%` }} /></span>
                  <b>{item.percent}%</b>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section aria-labelledby="bi-export" className="rp-panel">
          <h2 id="bi-export">{t('admin.bi.export.title', 'Export for BI')}</h2>
          <p className="hm-muted">{t('admin.bi.export.hint', 'Four files in CSV: open them in Excel or connect them to a BI tool.')}</p>
          <div className="hm-actions">
            {DATASETS.map((dataset) => (
              <Button disabled={busy !== null} key={dataset} onClick={() => { void download(dataset); }} size="sm" type="button" variant="secondary">
                {busy === dataset ? t('admin.bi.export.making', 'Making...') : t(`admin.bi.export.${dataset}`, dataset)}
              </Button>
            ))}
          </div>
          {problem && <p role="alert">{problem}</p>}
          <ApiAccess />
        </section>
      </div>
    </div>
  );
}

export function AdminBiPage(): ReactNode {
  const { t } = useTranslation();
  const navItems: AdminNavItem[] = [
    { label: t('admin.navLink', 'Admin'), href: '/admin' },
    { label: t('admin.bi.title', 'Unified dashboard'), href: '/admin/bi', isCurrent: true },
  ];
  return (
    <AdminPageLayout brandLabel={t('admin.navLink', 'Admin')} navItems={navItems} sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')}>
      <AdminPageHeader
        eyebrow={t('admin.bi.eyebrow', 'Main')}
        subtitle={t('admin.bi.subtitle', 'The main numbers of learning and checks on one page, and the files for BI tools.')}
        title={t('admin.bi.title', 'Unified dashboard')}
      />
      <BiContent />
    </AdminPageLayout>
  );
}
