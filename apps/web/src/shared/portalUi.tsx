import type { CSSProperties, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { formatDate } from './formatDate.js';
import type { PortalCourse, PortalCourseStatus } from '../app/portalCourses.js';

/** Stage 27.22: the cards of the learner portal as in the reference (coloured top, status chip, bar, one button). */
export const COVERS = [
  'linear-gradient(135deg, #d97706, #f59e0b)',
  'linear-gradient(135deg, #be185d, #ec4899)',
  'linear-gradient(135deg, #0f766e, #2dd4bf)',
  'linear-gradient(135deg, #4338ca, #818cf8)',
  'linear-gradient(135deg, #0369a1, #38bdf8)',
  'linear-gradient(135deg, #15803d, #4ade80)',
];

export const CARD: CSSProperties = { background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 16, boxShadow: 'var(--shadow-card)' };
export const GRID: CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 14 };
const CHIP_COLORS: Record<PortalCourseStatus, { bg: string; fg: string; bar: string }> = {
  done: { bg: 'var(--color-success-bg)', fg: 'var(--color-success)', bar: 'var(--color-success)' },
  overdue: { bg: 'var(--color-danger-bg, #fde8e8)', fg: 'var(--color-danger-text)', bar: 'var(--color-danger)' },
  progress: { bg: 'var(--color-warning-bg)', fg: 'var(--color-warning-text)', bar: 'var(--color-primary)' },
};

export function PortalIcon({ name, size = 22 }: { name: 'book' | 'ribbon' | 'file' | 'link' | 'check' | 'bell' | 'clock'; size?: number }) {
  const paths = {
    book: <path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3V4Zm0 13a3 3 0 0 1 3-3h11M9 8h6" />,
    ribbon: <><circle cx="12" cy="9" r="5" /><path d="m9 13-1.5 8L12 18.5l4.5 2.5L15 13" /></>,
    file: <path d="M7 3h7l4 4v14H7V3Zm7 0v4h4" />,
    link: <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />,
    check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
    clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
    bell: <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9Zm-8 12h4" />,
  };
  return <svg aria-hidden="true" fill="none" height={size} stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24" width={size}>{paths[name]}</svg>;
}

function StatusChip({ status }: { status: PortalCourseStatus }) {
  const { t } = useTranslation();
  const color = CHIP_COLORS[status];
  return <span style={{ background: color.bg, color: color.fg, borderRadius: 999, padding: '3px 10px', fontSize: 12, fontWeight: 800 }}>{t(`portal.status.${status}`)}</span>;
}

export function Bar({ value, status }: { value: number; status: PortalCourseStatus }) {
  return (
    <div aria-hidden="true" style={{ height: 6, background: 'var(--color-surface-muted)', borderRadius: 999, overflow: 'hidden' }}>
      <div style={{ width: `${Math.min(Math.max(value, 0), 100)}%`, height: '100%', background: CHIP_COLORS[status].bar, borderRadius: 999 }} />
    </div>
  );
}

/** `onOpen` shows the thing in a window instead; the address still works for «open in a new tab». */
export function ButtonLink({ href, children, primary = false, block = false, onOpen }: { href: string; children: ReactNode; primary?: boolean; block?: boolean; onOpen?: () => void }) {
  return (
    <a
      className={`ds-button ${primary ? 'ds-button--primary' : 'ds-button--secondary'} ds-button--sm`}
      href={href}
      onClick={onOpen ? (event) => { if (event.ctrlKey || event.metaKey || event.shiftKey) return; event.preventDefault(); onOpen(); } : undefined}
      style={block ? { display: 'flex', justifyContent: 'center', width: '100%' } : undefined}
    >
      {children}
    </a>
  );
}

export function CourseCard({ course }: { course: PortalCourse }) {
  const { t } = useTranslation();
  return (
    <article style={{ ...CARD, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
      <div aria-hidden="true" style={{ background: COVERS[course.colorIndex % COVERS.length], height: 64, display: 'grid', placeItems: 'center', color: '#fff' }}>
        <PortalIcon name="book" size={26} />
      </div>
      <div style={{ padding: '14px 16px 16px', display: 'grid', gap: 10 }}>
        <h3 style={{ margin: 0, fontSize: 15 }}><a href={`/learn/courses/${encodeURIComponent(course.id)}`} style={{ color: 'inherit', textDecoration: 'none' }}>{course.title}</a></h3>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 13 }}>
          <StatusChip status={course.status} />
          {course.dueAt ? <span style={{ color: 'var(--color-text-muted)' }}>{t('portal.due')} <span style={{ color: course.status === 'overdue' ? 'var(--color-danger)' : 'var(--color-text)' }}>{formatDate(course.dueAt, undefined, { dateStyle: 'short' })}</span></span> : null}
        </div>
        <Bar status={course.status} value={course.percentage} />
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <strong style={{ fontSize: 14 }}>{course.percentage}%</strong>
          <ButtonLink href={`/learn/courses/${encodeURIComponent(course.id)}`}>{t(course.isCompleted ? 'portal.open' : 'portal.continue')}</ButtonLink>
        </div>
      </div>
    </article>
  );
}
