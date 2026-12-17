import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AdminPageHeader, AdminPageLayout, type AdminNavItem } from '../shared/adminPage.js';
import { getCertificatePdfPath, listCertificates, sweepCertificateExpiry } from '../shared/api/certificates.js';
import type { CertificateSummary } from '../shared/api/types.js';
import { formatDate } from '../shared/formatDate.js';
import { Badge, Button, DataTable, Pagination, StatCard, StatsGrid, Toolbar, type Column } from '../shared/ui.js';
import { useAsyncData } from '../shared/useAsyncData.js';

const PAGE_SIZE = 50;
const SOON_DAYS = 30;

type Standing = 'valid' | 'soon' | 'expired' | 'revoked';

/** Stage 27.6: what a certificate is worth today: valid, ending within 30 days, expired, or revoked. */
export function certificateStanding(certificate: Pick<CertificateSummary, 'status' | 'validUntil'>, now: Date = new Date()): Standing {
  if (certificate.status === 'revoked') return 'revoked';
  const until = certificate.validUntil ? new Date(certificate.validUntil) : null;
  if (certificate.status === 'expired' || (until && until <= now)) return 'expired';
  if (until && until.getTime() - now.getTime() <= SOON_DAYS * 86_400_000) return 'soon';
  return 'valid';
}

const VARIANT: Record<Standing, 'published' | 'warning' | 'danger' | 'draft'> = { valid: 'published', soon: 'warning', expired: 'danger', revoked: 'draft' };

export function AdminCertificatesPage() {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState<'all' | Standing>('all');
  const [sweep, setSweep] = useState<{ busy: boolean; message: string | null }>({ busy: false, message: null });

  const navItems: AdminNavItem[] = [
    { label: t('admin.title', 'Admin'), href: '/admin' },
    { label: t('admin.certificates.title', 'Certificates'), href: '/admin/certificates', isCurrent: true },
  ];
  const { state, reload } = useAsyncData(() => listCertificates({ page, pageSize: PAGE_SIZE }), [page], {
    unauthenticated: t('admin.certificates.sessionExpired', 'Your session expired. Sign in again.'),
    error: t('admin.certificates.loadError', 'Unable to load certificates.'),
  });

  async function runSweep() {
    setSweep({ busy: true, message: null });
    try {
      const result = await sweepCertificateExpiry();
      setSweep({ busy: false, message: t('admin.certificates.swept', { expired: result.expired, assignments: result.assignments, notified: result.notified }) });
      await reload();
    } catch {
      setSweep({ busy: false, message: t('admin.certificates.sweepError', 'The check did not run. Try again.') });
    }
  }

  const items = state.status === 'loaded' ? state.data.items : [];
  const counts = { valid: 0, soon: 0, expired: 0, revoked: 0 } satisfies Record<Standing, number>;
  for (const item of items) counts[certificateStanding(item)] += 1;
  const rows = items.filter((item) => filter === 'all' || certificateStanding(item) === filter);
  const day = (value: string | null | undefined) => (value ? formatDate(value, locale) : t('admin.certificates.unlimited', 'No limit'));

  const columns: Column<CertificateSummary>[] = [
    { key: 'learner', label: t('admin.certificates.col.learner', 'Learner'), priority: 'primary', render: (item) => [item.user?.firstName, item.user?.lastName].filter(Boolean).join(' ') || item.user?.email || '—' },
    { key: 'course', label: t('admin.certificates.col.course', 'Course'), priority: 'primary', render: (item) => item.course?.title ?? '—' },
    { key: 'issued', label: t('admin.certificates.col.issued', 'Issued'), priority: 'secondary', render: (item) => day(item.issuedAt) },
    { key: 'until', label: t('admin.certificates.col.until', 'Valid until'), priority: 'secondary', render: (item) => day(item.validUntil) },
    { key: 'status', label: t('admin.certificates.col.status', 'Status'), priority: 'primary', render: (item) => {
      const standing = certificateStanding(item);
      return <Badge variant={VARIANT[standing]}>{t(`admin.certificates.standing.${standing}`, standing)}</Badge>;
    } },
    { key: 'pdf', label: '', priority: 'secondary', render: (item) => <a href={getCertificatePdfPath(item.id)} rel="noreferrer" target="_blank">PDF</a> },
  ];

  return (
    <AdminPageLayout brandLabel={t('admin.navLink', 'Admin')} sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')} navItems={navItems}>
      <AdminPageHeader
        eyebrow={t('admin.certificates.eyebrow', 'People')}
        title={t('admin.certificates.title', 'Certificates')}
        subtitle={t('admin.certificates.subtitle', 'Who holds a valid certificate, whose ends soon, and who has to pass the course again.')}
        action={<Button variant="secondary" size="sm" type="button" disabled={sweep.busy} onClick={() => void runSweep()}>{t('admin.certificates.sweep', 'Check validity')}</Button>}
      />
      {sweep.message ? <p role="status">{sweep.message}</p> : null}
      <StatsGrid>
        <StatCard label={t('admin.certificates.standing.valid', 'Valid')} value={counts.valid} />
        <StatCard label={t('admin.certificates.standing.soon', 'Ends within 30 days')} value={counts.soon} />
        <StatCard label={t('admin.certificates.standing.expired', 'Expired')} value={counts.expired} />
        <StatCard label={t('admin.certificates.standing.revoked', 'Revoked')} value={counts.revoked} />
      </StatsGrid>
      <Toolbar left={
        <select aria-label={t('admin.certificates.col.status', 'Status')} value={filter} onChange={(event) => setFilter(event.target.value as typeof filter)}>
            <option value="all">{t('admin.certificates.filterAll', 'All statuses')}</option>
            {(['valid', 'soon', 'expired', 'revoked'] as const).map((value) => <option key={value} value={value}>{t(`admin.certificates.standing.${value}`, value)}</option>)}
          </select>
      } />
      <DataTable<CertificateSummary>
        label={t('admin.certificates.title', 'Certificates')}
        columns={columns}
        rows={rows}
        keyExtractor={(item) => item.id}
        loading={state.status === 'loading'}
        emptyMessage={state.status === 'error' ? state.message : t('admin.certificates.empty', 'No certificates yet.')}
        responsiveDetails={{ label: t('courses.details'), expandLabel: (item) => `${t('courses.details')}: ${item.course?.title ?? ''}`, collapseLabel: (item) => `${t('courses.details')}: ${item.course?.title ?? ''}` }}
      />
      {state.status === 'loaded' ? <Pagination page={page} pageSize={PAGE_SIZE} total={state.data.total} onPage={setPage} /> : null}
    </AdminPageLayout>
  );
}
