import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import type { AdminHome } from '../../shared/api/adminHome.js';
import { LineIcon, type LineIconName } from '../../shared/lineIcons.js';
import { KpiRing, KpiSpark } from './homeSvg.js';
import { percentOf } from './model.js';

const PRIMARY = 'var(--color-primary)';

function Delta({ value, unit = '', text }: { value: number; unit?: string; text: string }) {
  return <span className={`hd-delta${value >= 0 ? ' hd-delta--up' : ' hd-delta--down'}`}><LineIcon name="trend" size={14} />{value >= 0 ? '+' : ''}{value}{unit} {text}</span>;
}

type CardProps = { href: string; icon: LineIconName; title: string; children: React.ReactNode; picture: React.ReactNode };

function KpiCard({ href, icon, title, children, picture }: CardProps) {
  return (
    <Link className="hd-card hd-kpi" to={href}>
      <div className="hd-kpi__head"><span aria-hidden="true" className="hd-kpi__icon"><LineIcon name={icon} size={18} /></span>{title}</div>
      <div className="hd-kpi__foot"><div>{children}</div>{picture}</div>
    </Link>
  );
}

/** The four numbers of the home page: each is a link to its list, with a small picture (a line or a ring). */
export function HomeKpis({ kpi }: { kpi: AdminHome['kpi'] }) {
  const { t } = useTranslation();
  const last30 = t('admin.home.kpi.last30');
  const { users, courses, completion, certificates } = kpi;
  return (
    <div className="hd-kpis">
      <KpiCard href="/admin/users" icon="users" picture={<KpiSpark color={PRIMARY} label={t('admin.home.kpi.users')} values={users.spark} />} title={t('admin.home.kpi.users')}>
        <b className="hd-kpi__value">{users.total}</b><Delta text={last30} value={users.last30} />
      </KpiCard>
      <KpiCard href="/admin/courses" icon="book" picture={<KpiRing color={PRIMARY} label={t('admin.home.kpi.courses')} percent={percentOf(courses.published, courses.total)} text={String(courses.published)} />} title={t('admin.home.kpi.courses')}>
        <b className="hd-kpi__value">{courses.published}<small> / {courses.total}</small></b><span className="hd-delta hd-delta--muted">{t('admin.home.kpi.published')}</span>
      </KpiCard>
      <KpiCard href="/admin/assignments" icon="activity" picture={<KpiRing color="#10b981" label={t('admin.home.kpi.completion')} percent={completion.percent} text={`${completion.percent}%`} />} title={t('admin.home.kpi.completion')}>
        <b className="hd-kpi__value">{completion.percent}%</b><Delta text={t('admin.home.kpi.perMonth')} unit="%" value={completion.deltaMonth} />
      </KpiCard>
      <KpiCard href="/admin/certificates" icon="award" picture={<KpiSpark color="#f59e0b" label={t('admin.home.kpi.certificates')} values={certificates.spark} />} title={t('admin.home.kpi.certificates')}>
        <b className="hd-kpi__value">{certificates.total}</b><Delta text={last30} value={certificates.last30} />
      </KpiCard>
    </div>
  );
}
