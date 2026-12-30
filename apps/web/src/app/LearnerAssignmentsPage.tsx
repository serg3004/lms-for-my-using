import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { listAssignments } from '../shared/api/assignments.js';
import { renderLoadGate } from '../shared/listPage.js';
import { Pagination } from '../shared/ui.js';
import { useAsyncData } from '../shared/useAsyncData.js';
import { useUrlPage, useUrlState } from '../shared/urlState.js';
import { dueTime, formatDueDate, getCourseTitle, getEffectiveStatus, isDueThisWeek, isOverdue, STATUS_BADGE, TYPE_BADGE, type ExtendedAssignment } from './learnerAssignments.js';

type AssignmentsData = { assignments: ExtendedAssignment[]; total: number; pageSize: number };

type StatusFilter = 'all' | 'assigned' | 'completed' | 'overdue';
type TypeFilter = 'all' | 'course';

function Badge({ bg, color, label }: { bg: string; color: string; label: string }) {
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', borderRadius: '999px',
      padding: '7px 10px', fontSize: '12px', fontWeight: 800,
      background: bg, color,
    }}>
      {label}
    </span>
  );
}

function SummaryCard({ value, label }: { value: number; label: string }) {
  return (
    <div style={{
      background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: '14px',
      padding: '18px', boxShadow: '0 6px 18px rgba(23,32,51,.04)',
    }}>
      <strong style={{ display: 'block', fontSize: '28px', marginBottom: '5px', color: 'var(--color-text)' }}>{value}</strong>
      <span style={{ color: 'var(--color-text-muted)', fontSize: '13px' }}>{label}</span>
    </div>
  );
}

function ProgressBar({ pct, success, label }: { pct: number; success?: boolean; label: string }) {
  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', marginBottom: '8px', fontSize: '13px' }}>
        <span style={{ color: 'var(--color-text-muted)' }}>{label}</span>
        <strong style={{ color: 'var(--color-text)' }}>{pct}%</strong>
      </div>
      <div style={{ height: '9px', background: 'var(--color-surface-muted)', borderRadius: '999px', overflow: 'hidden' }}>
        <div style={{
          height: '100%', borderRadius: '999px', width: `${pct}%`,
          background: success ? 'var(--color-success)' : 'linear-gradient(90deg,#4f46e5,#7c3aed)',
          transition: 'width .3s ease',
        }} />
      </div>
    </div>
  );
}

function Summary({ assignments }: { assignments: ExtendedAssignment[] }) {
  const { t } = useTranslation();
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: '16px', marginBottom: '22px' }}>
      <SummaryCard value={assignments.filter((a) => a.status !== 'completed').length} label={t('assignments.statsActive')} />
      <SummaryCard value={assignments.filter((a) => isDueThisWeek(a.dueAt)).length} label={t('assignments.statsDueWeek')} />
      <SummaryCard value={assignments.filter((a) => isOverdue(a.dueAt) && a.status !== 'completed').length} label={t('assignments.statsOverdue')} />
      <SummaryCard value={assignments.filter((a) => a.status === 'completed').length} label={t('assignments.statsCompleted')} />
    </div>
  );
}

export function LearnerAssignmentsPage() {
  const { t } = useTranslation();
  const [page, setPage] = useUrlPage();
  const { state: loadState } = useAsyncData<AssignmentsData>(
    async () => {
      const result = await listAssignments({ page, pageSize: 100 });
      return { assignments: result.items as ExtendedAssignment[], total: result.total, pageSize: result.pageSize };
    },
    [page, t],
    { unauthenticated: t('assignments.sessionExpired'), error: t('assignments.loadError') },
  );
  const [search, setSearch] = useUrlState('q', '');
  const [statusFilter, setStatusFilter] = useUrlState<StatusFilter>('status', 'all');
  const [typeFilter, setTypeFilter] = useUrlState<TypeFilter>('type', 'all');
  const [sort, setSort] = useUrlState<'' | 'due'>('sort', '');

  const filtered = useMemo(() => {
    const all = loadState.status === 'loaded' ? loadState.data.assignments : [];
    const q = search.toLowerCase();
    return all.filter((a) => {
      const title = getCourseTitle(a) ?? '';
      const matchesSearch = !q || title.toLowerCase().includes(q);
      const effective = getEffectiveStatus(a);
      const matchesStatus = statusFilter === 'all' || effective === statusFilter;
      const matchesType = typeFilter === 'all' || typeFilter === 'course';
      return matchesSearch && matchesStatus && matchesType;
    }).sort((a, b) => (sort === 'due' ? dueTime(a) - dueTime(b) : 0));
  }, [loadState, search, statusFilter, typeFilter, sort]);

  if (loadState.status !== 'loaded') {
    return renderLoadGate(loadState, t, {
      title: t('assignments.title'), loadingMessage: t('assignments.loading'), frame: 'plain',
      errorAction: <a href="/learn">{t('learner.navLink')}</a>,
    });
  }

  const { assignments, total, pageSize } = loadState.data;

  return (
    <>
      {/* Page header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '20px', marginBottom: '22px' }}>
        <div>
          <div style={{ color: 'var(--color-primary)', fontWeight: 800, fontSize: '12px', textTransform: 'uppercase', letterSpacing: '.1em', marginBottom: '8px' }}>
            {t('learner.navLink')}
          </div>
          <h1 style={{ margin: '0', fontSize: 'clamp(28px,4vw,38px)', fontWeight: 800, color: 'var(--color-text)' }}>
            {t('assignments.title')}
          </h1>
          <p style={{ margin: '10px 0 0', color: 'var(--color-text-muted)', lineHeight: 1.6, maxWidth: '760px', fontSize: '14px' }}>
            {t('assignments.subtitle')}
          </p>
        </div>
      </div>

      <Summary assignments={assignments} />

      {/* Toolbar */}
      <div style={{ display: 'flex', gap: '12px', alignItems: 'center', marginBottom: '18px', flexWrap: 'wrap' }}>
        <input
          type="search"
          aria-label={t('assignments.searchPlaceholder')} placeholder={t('assignments.searchPlaceholder')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{
            padding: '11px 14px', border: '1px solid var(--color-border)', borderRadius: '12px',
            background: 'var(--color-surface-muted)', fontSize: '14px', minWidth: '220px',
          }}
        />
        <select
          aria-label={t('assignments.status')}
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
          style={{ padding: '11px 13px', border: '1px solid var(--color-border)', background: 'var(--color-surface)', borderRadius: '12px', fontSize: '14px', color: 'var(--color-text)' }}
        >
          <option value="all">{t('assignments.filterAll')}</option>
          <option value="assigned">{t('assignments.filterActive')}</option>
          <option value="overdue">{t('assignments.filterOverdue')}</option>
          <option value="completed">{t('assignments.filterCompleted')}</option>
        </select>
        <select
          aria-label={t('assignments.typeFilterLabel')}
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as TypeFilter)}
          style={{ padding: '11px 13px', border: '1px solid var(--color-border)', background: 'var(--color-surface)', borderRadius: '12px', fontSize: '14px', color: 'var(--color-text)' }}
        >
          <option value="all">{t('assignments.filterAllTypes')}</option>
          <option value="course">{t('assignments.filterTypeCourse')}</option>
        </select>
        <div style={{ flex: 1 }} />
        <button
          type="button"
          aria-pressed={sort === 'due'}
          style={{ height: '44px', border: `1px solid var(${sort === 'due' ? '--color-primary' : '--color-border'})`, background: sort === 'due' ? 'var(--color-accent-soft)' : 'var(--color-surface)', borderRadius: '12px', padding: '0 13px', fontSize: '14px', cursor: 'pointer', color: 'var(--color-text)' }}
          onClick={() => setSort(sort === 'due' ? '' : 'due')}
        >
          {t('assignments.sortNearest', 'Сначала ближайшие')}
        </button>
      </div>

      {/* Assignment list */}
      {filtered.length === 0 ? (
        <div style={{
          textAlign: 'center', padding: '50px 20px', background: 'var(--color-surface)',
          border: '1px solid var(--color-border)', borderRadius: '20px',
        }}>
          <div style={{ fontSize: '40px', marginBottom: '10px' }}>⌕</div>
          <strong style={{ display: 'block', fontSize: '22px', margin: '10px 0 6px', color: 'var(--color-text)' }}>
            {t('assignments.empty')}
          </strong>
          <span style={{ color: 'var(--color-text-muted)' }}>{t('assignments.emptyHint')}</span>
        </div>
      ) : (
        <div style={{ display: 'grid', gap: '14px' }}>
          {filtered.map((assignment) => {
            const effective = getEffectiveStatus(assignment);
            const statusBadge = STATUS_BADGE[effective];
            const courseTitle = getCourseTitle(assignment);
            const overdue = isOverdue(assignment.dueAt) && assignment.status !== 'completed';
            const pct = assignment.status === 'completed' ? 100 : 0;
            const dueDate = formatDueDate(assignment.dueAt);
            const href = `/learn/assignments/${encodeURIComponent(assignment.id)}`;

            return (
              <a key={assignment.id} href={href} style={{ textDecoration: 'none', color: 'inherit' }}>
                <article className="ld-split ld-split--hero" style={{
                  '--ld-cols': 'minmax(0,1fr) 210px 160px',
                  background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: '20px',
                  boxShadow: '0 10px 28px rgba(23,32,51,.07)', padding: '20px',
                  transition: 'transform .16s ease, box-shadow .16s ease',
                } as React.CSSProperties}>
                  {/* Main column */}
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap', marginBottom: '8px' }}>
                      <Badge bg={statusBadge.bg} color={statusBadge.color} label={t(statusBadge.labelKey)} />
                      <Badge bg={TYPE_BADGE.bg} color={TYPE_BADGE.color} label={t(TYPE_BADGE.labelKey)} />
                    </div>
                    <h2 style={{ margin: '0 0 7px', fontSize: '20px', fontWeight: 700, color: 'var(--color-text)', lineHeight: 1.35 }}>
                      {courseTitle ?? t('assignments.courseLabel')}
                    </h2>
                    {(assignment.userName ?? assignment.groupName) ? (
                      <div style={{ color: 'var(--color-text-muted)', fontSize: '13px', marginBottom: '12px' }}>
                        {assignment.userName ?? assignment.groupName}
                      </div>
                    ) : courseTitle ? (
                      <div style={{ color: 'var(--color-text-muted)', fontSize: '13px', marginBottom: '12px' }}>
                        {t('assignments.courseLabel')}: {courseTitle}
                      </div>
                    ) : null}
                  </div>

                  {/* Progress column */}
                  <div style={{ minWidth: 0 }}>
                    <ProgressBar pct={pct} success={assignment.status === 'completed'} label={t('courseDetail.factsProgress')} />
                  </div>

                  {/* Due date column */}
                  <div style={{ display: 'grid', gap: '8px', justifyItems: 'end' }}>
                    <div>
                      <div style={{ color: 'var(--color-text-muted)', fontSize: '12px', marginBottom: '4px' }}>
                        {assignment.status === 'completed' ? t('assignments.completedAt') : t('assignments.dueAt')}
                      </div>
                      {dueDate ? (
                        <strong style={{ fontSize: '15px', color: overdue ? 'var(--color-danger-text)' : 'var(--color-text)' }}>
                          {dueDate}
                        </strong>
                      ) : (
                        <span style={{ color: 'var(--color-text-muted)', fontSize: '13px' }}>{t('assignments.notAvailable')}</span>
                      )}
                    </div>
                    <span style={{
                      display: 'inline-block', padding: '11px 14px',
                      background: assignment.status === 'completed' ? 'var(--color-surface)' : 'var(--color-primary)',
                      color: assignment.status === 'completed' ? 'var(--color-text)' : 'var(--color-on-primary)',
                      borderRadius: '12px', fontSize: '14px', fontWeight: 800,
                      border: assignment.status === 'completed' ? '1px solid var(--color-border)' : 'none',
                      width: '100%', textAlign: 'center',
                    }}>
                      {assignment.status === 'completed' ? t('assignments.viewResult') : t('assignments.open')}
                    </span>
                  </div>
                </article>
              </a>
            );
          })}
        </div>
      )}

      <Pagination page={page} pageSize={pageSize} total={total} onPage={setPage} />
    </>
  );
}
