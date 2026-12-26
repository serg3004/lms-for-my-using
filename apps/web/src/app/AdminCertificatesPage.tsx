import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AdminPageHeader, AdminPageLayout, type AdminNavItem } from '../shared/adminPage.js';
import { listCertificates } from '../shared/api/certificates.js';
import type { CertificateSummary } from '../shared/api/types.js';
import { KpiRow, SearchBox, Segmented, useToast } from '../shared/learning.js';
import { LineIcon } from '../shared/lineIcons.js';
import { Button, Pagination } from '../shared/ui.js';
import { useRights, when } from '../shared/rights.js';
import { useAsyncData } from '../shared/useAsyncData.js';
import { CertificateWindow } from './certificates/CertificateWindow.js';
import { CertificatesTable } from './certificates/CertificatesTable.js';
import { certificateActions } from './certificates/useCertificateActions.js';

const PAGE_SIZE = 50;
type Tab = '' | 'valid' | 'soon' | 'expired';

export function AdminCertificatesPage() {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const [page, setPage] = useState(1);
  const [tab, setTab] = useState<Tab>('');
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [opened, setOpened] = useState<CertificateSummary | null>(null);
  const toast = useToast();
  const rights = useRights();

  useEffect(() => {
    const timer = setTimeout(() => { setQ(search.trim()); setPage(1); }, 250);
    return () => clearTimeout(timer);
  }, [search]);

  const navItems: AdminNavItem[] = [
    { label: t('admin.title', 'Admin'), href: '/admin' },
    { label: t('admin.certificates.title', 'Certificates'), href: '/admin/certificates', isCurrent: true },
  ];
  const { state, reload } = useAsyncData(() => listCertificates({ page, pageSize: PAGE_SIZE, ...(tab ? { standing: tab } : {}), ...(q ? { q } : {}) }), [page, tab, q], {
    unauthenticated: t('admin.certificates.sessionExpired', 'Your session expired. Sign in again.'),
    error: t('admin.certificates.loadError', 'Unable to load certificates.'),
  });

  const actions = certificateActions(t, toast, { onRevoked: () => setOpened(null), reload });
  const items = state.status === 'loaded' ? state.data.items : [];
  const counts = state.status === 'loaded' ? state.data.counts : undefined;
  return (
    <AdminPageLayout brandLabel={t('admin.navLink', 'Admin')} sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')} navItems={navItems}>
      <div className="hd-page lr-page">
        <AdminPageHeader
          eyebrow={t('learn.eyebrow')}
          title={t('admin.certificates.title', 'Certificates')}
          subtitle={t('learn.certs.subtitle')}
          primary={when(rights.remind, <Button variant="secondary" type="button" onClick={() => void actions.remindAll()}><LineIcon name="bell" size={16} />{t('learn.certs.remindAll')}</Button>)}
        />
        <KpiRow items={[
          { key: 'all', icon: 'award', tone: 'info', value: counts?.all ?? 0, label: t('learn.certs.kpiAll') },
          { key: 'valid', icon: 'check', tone: 'ok', value: counts?.valid ?? 0, label: t('learn.certs.kpiValid') },
          { key: 'soon', icon: 'clock', tone: 'warn', value: counts?.soon ?? 0, label: t('learn.certs.kpiSoon') },
          { key: 'expired', icon: 'alert', tone: 'bad', value: counts?.expired ?? 0, label: t('learn.certs.kpiExpired') },
        ]} />
        <div className="lr-tools">
          <SearchBox label={t('learn.certs.searchLabel')} onChange={setSearch} placeholder={t('learn.certs.searchPlaceholder')} value={search} />
          <Segmented<Tab> label={t('learn.certs.tabsLabel')} onChange={(value) => { setTab(value); setPage(1); }} value={tab} options={[
            { value: '', label: t('learn.certs.tabAll') }, { value: 'valid', label: t('learn.certs.tabValid') },
            { value: 'soon', label: t('learn.certs.tabSoon') }, { value: 'expired', label: t('learn.certs.tabExpired') },
          ]} />
        </div>
        {state.status !== 'loaded' ? <p className="lr-empty" role="status">{state.status === 'loading' ? t('learn.loading') : state.message}</p> : items.length === 0 ? (
          <div className="lr-card"><p className="lr-empty"><b>{t('learn.certs.emptyTitle')}</b><br />{t('learn.certs.emptyHint')}</p></div>
        ) : <CertificatesTable items={items} locale={locale} onOpen={setOpened} onReassign={when(rights.remind, (item: CertificateSummary) => void actions.reassign(item))} t={t} />}
        {state.status === 'loaded' ? <Pagination page={page} pageSize={PAGE_SIZE} total={state.data.total} onPage={setPage} /> : null}
      </div>
      {opened ? <CertificateWindow certificate={opened} locale={locale} onClose={() => setOpened(null)} onRevoke={when(rights.remind, () => void actions.revoke(opened))} /> : null}
      {toast.node}
    </AdminPageLayout>
  );
}
