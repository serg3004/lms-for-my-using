import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { AdminPageHeader, AdminPageLayout, type AdminNavItem } from '../shared/adminPage.js';
import { getBiFile, getBiSummary, type BiDatasetKey, type BiSummary } from '../shared/api/adminHome.js';
import { downloadCsvFile } from '../shared/downloadCsv.js';
import { LineIcon } from '../shared/lineIcons.js';
import { useRights } from '../shared/rights.js';
import { Button, PageState } from '../shared/ui.js';
import { useAsyncData } from '../shared/useAsyncData.js';
import { BiApiAccess } from './bi/BiApiAccess.js';
import { BiDepartments, BiTiles } from './bi/BiTiles.js';

const DATASETS: readonly BiDatasetKey[] = ['learning', 'checks', 'structure', 'summary'];

function BiContent() {
  const { t, i18n } = useTranslation();
  const rights = useRights();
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
    <div className="bi-page">
      {truncated && <p className="rp-note" role="status">{t('admin.reportsPage.truncated', 'There is too much data: only the first 5000 records are counted. Narrow the period or add a filter.')}</p>}
      <BiTiles tiles={tiles} />
      <div className="bi-split">
        <BiDepartments departments={departments} />
        {rights.biExport ? <section aria-labelledby="bi-export" className="hd-card">
          <div className="hd-card__head"><h2 className="hd-card__title" id="bi-export">{t('admin.bi.export.title', 'Export for BI')}</h2></div>
          <div className="hd-card__body">
            <p className="bi-hint">{t('admin.bi.export.hint', 'CSV tables open in Excel, Power BI and Looker Studio. Turn on API access for a permanent connection.')}</p>
            <div className="bi-actions">
              {DATASETS.map((dataset) => (
                <Button disabled={busy !== null} key={dataset} onClick={() => { void download(dataset); }} type="button" variant="secondary">
                  <LineIcon name="download" size={16} />
                  {busy === dataset ? t('admin.bi.export.making', 'Making...') : t(`admin.bi.export.${dataset}`, dataset)}
                </Button>
              ))}
            </div>
            {problem && <p role="alert">{problem}</p>}
            <BiApiAccess />
          </div>
        </section> : null}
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
