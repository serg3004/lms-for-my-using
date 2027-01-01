import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { CertificateSummary } from '../shared/apiClient.js';
import { listCertificates } from '../shared/api/certificates.js';
import { DownloadAllCertificates } from './CertificateDownloads.js';
import { PortalCertificateWindow } from './PortalCertificateWindow.js';
import { getReadableTitle } from '../shared/displayLabels.js';
import { formatNullableDate } from '../shared/formatDate.js';
import { AdminPageHeader } from '../shared/adminPage.js';
import { ButtonLink, CARD, COVERS, GRID, PortalIcon } from '../shared/portalUi.js';
import { PageState } from '../shared/ui.js';
import { useAsyncData } from '../shared/useAsyncData.js';
import { useUrlState } from '../shared/urlState.js';

type ReadableCertificateSummary = CertificateSummary & {
  courseTitle?: string | null;
  course?: { title?: string | null } | null;
};

type LearnerCertificatesData = { certificates: ReadableCertificateSummary[]; total: number; pageSize: number };

const COLORS = {
  surface: 'var(--color-surface)',
  soft: 'var(--color-surface-muted)',
  text: 'var(--color-text)',
  muted: 'var(--color-text-muted)',
  border: 'var(--color-border)',
  primary: 'var(--color-primary)',
  success: 'var(--color-success)',
  successSoft: 'var(--color-success-bg)',
};

function getCertificateHref(certificateId: string) {
  return `/learn/certificates/${encodeURIComponent(certificateId)}`;
}

function getCourseTitle(certificate: ReadableCertificateSummary, fallback: string) {
  return getReadableTitle(certificate.courseTitle ?? certificate.course?.title, fallback);
}

type StatusFilter = 'all' | 'issued' | 'revoked';

export function LearnerCertificatesPage() {
  const { t } = useTranslation();
  const [statusFilter, setStatusFilter] = useUrlState<StatusFilter>('status', 'all');
  const [yearFilter, setYearFilter] = useUrlState<string>('year', 'all');
  const [opened, setOpened] = useState<{ id: string; number: string } | null>(null);

  const { state: loadState } = useAsyncData<LearnerCertificatesData>(
    async () => {
      const result = await listCertificates({ page: 1, pageSize: 100 });
      return { certificates: result.items, total: result.total, pageSize: result.pageSize };
    },
    [t],
    { unauthenticated: t('certificates.sessionExpired'), error: t('certificates.loadError') },
  );

  const loginAction = <a href="/login">{t('login.navLink')}</a>;
  const learnerAction = <a href="/learn">{t('learner.navLink')}</a>;

  const years = useMemo(() => {
    if (loadState.status !== 'loaded') return [];
    const set = new Set(loadState.data.certificates.map((c) => new Date(c.issuedAt).getFullYear().toString()));
    return [...set].sort((a, b) => Number(b) - Number(a));
  }, [loadState]);

  const filtered = useMemo(() => {
    if (loadState.status !== 'loaded') return [];
    return loadState.data.certificates.filter((certificate) => {
      const matchesStatus = statusFilter === 'all' || certificate.status === statusFilter;
      const matchesYear =
        yearFilter === 'all' || new Date(certificate.issuedAt).getFullYear().toString() === yearFilter;
      return matchesStatus && matchesYear;
    });
  }, [loadState, statusFilter, yearFilter]);

  if (loadState.status === 'loading') {
    return <PageState message={t('certificates.loading')} variant="loading" />;
  }

  if (loadState.status === 'unauthenticated') {
    return (
      <PageState title={t('certificates.title')} message={loadState.message} variant="error" action={loginAction} />
    );
  }

  if (loadState.status === 'notFound' || loadState.status === 'error') {
    return (
      <PageState title={t('certificates.title')} message={loadState.message} variant="error" action={learnerAction} />
    );
  }


  const field = { border: `1px solid ${COLORS.border}`, background: COLORS.surface, borderRadius: 10, padding: '9px 12px', width: 'auto', color: COLORS.text } as const;

  return (
    <>
      <AdminPageHeader eyebrow={t('portal.eyebrow')} subtitle={t('portal.certificates.subtitle')} title={t('portal.certificates.title')} />

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', margin: '0 0 16px', alignItems: 'center' }}>
        <select aria-label={t('certificates.filterAll')} onChange={(e) => setStatusFilter(e.target.value as StatusFilter)} style={field} value={statusFilter}>
          <option value="all">{t('certificates.filterAll')}</option>
          <option value="issued">{t('certificates.filterIssued')}</option>
          <option value="revoked">{t('certificates.filterRevoked')}</option>
        </select>
        <select aria-label={t('certificates.filterAllYears')} onChange={(e) => setYearFilter(e.target.value)} style={field} value={yearFilter}>
          <option value="all">{t('certificates.filterAllYears')}</option>
          {years.map((year) => <option key={year} value={year}>{year}</option>)}
        </select>
        <div style={{ flex: 1 }} />
        {filtered.length > 1 ? <DownloadAllCertificates ids={filtered.map((certificate) => certificate.id)} /> : null}
      </div>

      {filtered.length === 0 ? (
        <div style={{ textAlign: 'center', padding: 40, background: COLORS.surface, border: `1px solid ${COLORS.border}`, borderRadius: 16 }}>
          <strong>{t('certificates.empty')}</strong>
          <p style={{ color: COLORS.muted, margin: '8px 0 0' }}>{t('certificates.emptyHint')}</p>
        </div>
      ) : (
        <div style={GRID}>
          {filtered.map((certificate) => {
            const courseTitle = getCourseTitle(certificate, 'Course');
            const isIssued = certificate.status === 'issued';
            const shortId = certificate.id.replace(/-/g, '').slice(0, 10).toUpperCase();
            return (
              <article key={certificate.id} style={{ ...CARD, padding: 14, display: 'grid', gap: 10, alignContent: 'start' }}>
                <div aria-hidden="true" style={{ background: COVERS[0], borderRadius: 10, height: 76, display: 'grid', placeItems: 'center', color: '#fff' }}>
                  <PortalIcon name="ribbon" size={30} />
                </div>
                <h3 style={{ margin: 0, fontSize: 15 }}>{courseTitle}</h3>
                <span style={{ color: COLORS.muted, fontSize: 12 }}>
                  {t('portal.certificates.number', { n: shortId })} · {formatNullableDate(certificate.issuedAt, t('certificates.notAvailable'), undefined, { dateStyle: 'medium' })}
                  {certificate.validUntil ? ` · ${t('certificates.validity')}: ${formatNullableDate(certificate.validUntil, '', undefined, { dateStyle: 'medium' })}` : ''}
                </span>
                {isIssued ? null : <span style={{ color: 'var(--color-danger)', fontSize: 12, fontWeight: 800 }}>{t('portal.certificates.revoked')}</span>}
                <ButtonLink block href={getCertificateHref(certificate.id)} onOpen={() => setOpened({ id: certificate.id, number: shortId })}>{t('portal.certificates.open')}</ButtonLink>
              </article>
            );
          })}
        </div>
      )}
      {opened ? <PortalCertificateWindow certificateId={opened.id} number={opened.number} onClose={() => setOpened(null)} /> : null}
    </>
  );
}
