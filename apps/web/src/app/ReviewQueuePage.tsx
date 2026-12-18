import { useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { apiRequest } from '../shared/apiClient.js';
import { AdminPageHeader, AdminPageLayout, type AdminNavItem } from '../shared/adminPage.js';
import { searchChecklistReviewQueue } from '../shared/api/checklists.js';
import type { PaginatedResponse } from '../shared/api/types.js';
import { formatDate } from '../shared/formatDate.js';
import { guestLabel } from '../shared/guestLabel.js';
import { InstructorPageLayout } from '../shared/instructorLayout.js';
import { Button, Dialog, EmptyState, PageState, StatusBadge, Tabs } from '../shared/ui.js';
import { useAsyncData } from '../shared/useAsyncData.js';
import {
  assessmentRows,
  checklistRows,
  EMPTY_REVIEW_FILTERS,
  excerpt,
  filterReviewRows,
  fullName,
  sortReviewRows,
  waitingDays,
  type AssessmentReviewAnswer,
  type ReviewFilters,
  type ReviewRow,
} from './admin-reviews/model.js';

type ReviewData = { pending: ReviewRow[]; reviewed: ReviewRow[]; partial: boolean };
type AnswersPage = { answers: AssessmentReviewAnswer[]; next: string | null };

/** Up to four pages of 50 answers: enough for a review desk, and the screen says when a source is cut off. */
async function loadAnswers(status: 'pending' | 'reviewed', signal: AbortSignal): Promise<AssessmentReviewAnswer[]> {
  const all: AssessmentReviewAnswer[] = [];
  let after: string | null = null;
  for (let page = 0; page < 4; page += 1) {
    const query = new URLSearchParams({ status });
    if (after) query.set('after', after);
    const result: AnswersPage = await apiRequest<AnswersPage>(`/assessment-reviews?${query}`, { signal });
    all.push(...result.answers);
    if (!result.next) break;
    after = result.next;
  }
  return all;
}

async function optional<T>(load: () => Promise<T>, fallback: T, onFail: () => void): Promise<T> {
  try {
    return await load();
  } catch {
    onFail();
    return fallback;
  }
}

export function ReviewQueueContent() {
  const { t, i18n } = useTranslation();
  const titleId = useId();
  const [tab, setTab] = useState<'pending' | 'reviewed'>('pending');
  const [filters, setFilters] = useState<ReviewFilters>(EMPTY_REVIEW_FILTERS);
  const [open, setOpen] = useState<ReviewRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [returnError, setReturnError] = useState(false);
  const scoreRef = useRef<HTMLInputElement>(null);
  const commentRef = useRef<HTMLTextAreaElement>(null);

  const { state, reload } = useAsyncData<ReviewData>(
    async (signal) => {
      let partial = false;
      const fail = () => { partial = true; };
      const [pendingAnswers, reviewedAnswers, pendingLists, reviewedLists, users] = await Promise.all([
        optional(() => loadAnswers('pending', signal), [], fail),
        optional(() => loadAnswers('reviewed', signal), [], fail),
        optional(() => searchChecklistReviewQueue({ assignment: 'all', status: 'submitted', pageSize: 100 }), null, fail),
        optional(() => searchChecklistReviewQueue({ assignment: 'all', status: 'completed', pageSize: 100 }), null, fail),
        optional(() => apiRequest<PaginatedResponse<{ id: string; firstName: string; lastName: string | null }>>('/users?pageSize=200', { signal }), null, () => undefined),
      ]);
      const names = new Map((users?.items ?? []).map((user) => [user.id, fullName(user)] as const));
      const guest = guestLabel(t, null);
      return {
        pending: sortReviewRows([...assessmentRows(pendingAnswers, 'pending'), ...checklistRows(pendingLists?.items ?? [], 'pending', names, guest)], 'pending'),
        reviewed: sortReviewRows([...assessmentRows(reviewedAnswers, 'reviewed'), ...checklistRows(reviewedLists?.items ?? [], 'reviewed', names, guest)], 'reviewed'),
        partial,
      };
    },
    [t],
    {
      unauthenticated: t('admin.reviews.sessionExpired', 'Your session expired. Sign in again.'),
      error: t('admin.reviews.loadError', 'Unable to load the works to check.'),
    },
  );

  if (state.status === 'loading') return <PageState message={t('admin.reviews.loading', 'Loading works to check...')} variant="loading" />;
  if (state.status !== 'loaded') return <PageState title={t('admin.reviews.title', 'Review of works')} message={state.message} variant="error" />;

  const { data } = state;
  const rows = filterReviewRows(tab === 'pending' ? data.pending : data.reviewed, filters);
  const now = Date.now();

  function openRow(row: ReviewRow) {
    setNotice(null);
    setReturnError(false);
    setOpen(row);
  }

  async function saveReview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!open || busy) return;
    setBusy(true);
    try {
      await apiRequest(`/assessment-reviews/${open.id}`, {
        method: 'POST',
        body: JSON.stringify({ score: Number(scoreRef.current?.value ?? 0), comment: commentRef.current?.value ?? '' }),
      });
      setOpen(null);
      setNotice({ tone: 'ok', text: t('admin.reviews.saved', 'The score is saved. The learner will see it.') });
      await reload();
    } catch {
      setNotice({ tone: 'error', text: t('admin.reviews.saveError', 'Unable to save the score. Check the score and try again.') });
    } finally {
      setBusy(false);
    }
  }

  async function returnForRework() {
    if (!open || busy) return;
    const comment = commentRef.current?.value.trim() ?? '';
    if (!comment) {
      setReturnError(true);
      commentRef.current?.focus();
      return;
    }
    setBusy(true);
    try {
      await apiRequest(`/assessment-reviews/${open.id}/return`, { method: 'POST', body: JSON.stringify({ comment }) });
      setOpen(null);
      setNotice({ tone: 'ok', text: t('admin.reviews.returned', 'The answer is sent back. The learner got a notification and can answer again.') });
      await reload();
    } catch {
      setNotice({ tone: 'error', text: t('admin.reviews.returnError', 'Unable to send the answer back. Try again.') });
    } finally {
      setBusy(false);
    }
  }

  const sourceLabel = (row: ReviewRow) => (row.source === 'assessment' ? t('admin.reviews.source.assessment', 'Test answer') : t('admin.reviews.source.checklist', 'Checklist'));

  return (
    <div className="rv-page">
      <div className="rv-bar">
        <Tabs
          idPrefix="reviews"
          label={t('admin.reviews.tabsLabel', 'Works to check')}
          onChange={(key) => setTab(key as typeof tab)}
          tabs={[
            { key: 'pending', label: `${t('admin.reviews.tab.pending', 'Waiting for review')} (${data.pending.length})` },
            { key: 'reviewed', label: `${t('admin.reviews.tab.reviewed', 'Reviewed')} (${data.reviewed.length})` },
          ]}
          value={tab}
        />
        <label className="rv-search">
          <span className="rv-sr">{t('admin.reviews.searchLabel', 'Search works')}</span>
          <input
            onChange={(event) => setFilters({ ...filters, search: event.target.value })}
            placeholder={t('admin.reviews.searchPlaceholder', 'Learner, test or answer')}
            type="search"
            value={filters.search}
          />
        </label>
        <select aria-label={t('admin.reviews.sourceLabel', 'Source')} onChange={(event) => setFilters({ ...filters, source: event.target.value as ReviewFilters['source'] })} value={filters.source}>
          <option value="all">{t('admin.reviews.source.all', 'All sources')}</option>
          <option value="assessment">{t('admin.reviews.source.assessmentPlural', 'Test answers')}</option>
          <option value="checklist">{t('admin.reviews.source.checklistPlural', 'Checklists')}</option>
        </select>
      </div>

      {data.partial && <p className="rv-note" role="status">{t('admin.reviews.partial', 'Some works are not shown: your role cannot see one of the sources.')}</p>}
      {notice && <p className={`rv-note rv-note--${notice.tone}`} role={notice.tone === 'error' ? 'alert' : 'status'}>{notice.text}</p>}

      <div aria-labelledby={`reviews-tab-${tab}`} id="reviews-panel" role="tabpanel">
        {rows.length === 0 ? (
          <EmptyState
            title={tab === 'pending' ? t('admin.reviews.emptyPendingTitle', 'Everything is checked') : t('admin.reviews.emptyReviewedTitle', 'Nothing here yet')}
            message={tab === 'pending'
              ? t('admin.reviews.emptyPending', 'New works will appear here as soon as learners send them.')
              : t('admin.reviews.emptyReviewed', 'Works you have checked will appear here.')}
          />
        ) : (
          <ul className="rv-list">
            {rows.map((row) => {
              const days = waitingDays(row.at, now);
              return (
                <li className="rv-card" key={row.key}>
                  <div className="rv-card__head">
                    <b>{row.person || t('admin.reviews.unknownPerson', 'Unknown learner')}</b>
                    <StatusBadge>{sourceLabel(row)}</StatusBadge>
                  </div>
                  <small className="rv-card__meta">{[row.title, row.subtitle].filter(Boolean).join(' · ')}</small>
                  {row.text && <p className="rv-card__text">{excerpt(row.text)}</p>}
                  {row.state === 'reviewed' && row.source === 'assessment' && (
                    <p className="rv-card__text"><b>{t('admin.reviews.scoreLine', 'Score: {{score}} of {{max}}', { score: row.score ?? 0, max: row.maxScore ?? 0 })}</b>{row.comment ? ` · ${excerpt(row.comment, 120)}` : ''}</p>
                  )}
                  {row.state === 'reviewed' && row.source === 'checklist' && row.percentage != null && (
                    <p className="rv-card__text"><b>{row.percentage}%</b> · {row.passed ? t('admin.reviews.passed', 'Passed') : t('admin.reviews.notPassed', 'Not passed')}</p>
                  )}
                  <div className="rv-card__foot">
                    <small>
                      {formatDate(row.at, i18n.language)}
                      {row.state === 'pending' && days > 0 ? ` · ${t('admin.reviews.waiting', 'waiting {{days}} d.', { days })}` : ''}
                    </small>
                    {row.state === 'reviewed' ? (
                      <StatusBadge tone="success">{t('admin.reviews.done', 'Checked')}</StatusBadge>
                    ) : row.source === 'assessment' ? (
                      <Button disabled={!row.canReview} onClick={() => openRow(row)} size="sm" type="button" variant="primary">{t('admin.reviews.check', 'Check')}</Button>
                    ) : (
                      <Link className="ds-button ds-button--primary ds-button--sm" to="/instructor/checklists">{t('admin.reviews.check', 'Check')}</Link>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <Dialog labelledBy={titleId} onClose={() => setOpen(null)} open={open !== null} style={{ width: 'min(560px, 94vw)' }}>
        {open && (
          <form className="rv-dialog" onSubmit={(event) => void saveReview(event)}>
            <h2 id={titleId}>{t('admin.reviews.dialogTitle', 'Check the answer')}</h2>
            <p><b>{open.person}</b><br /><small>{[open.title, open.subtitle].filter(Boolean).join(' · ')}</small></p>
            <p className="rv-answer">{open.text}</p>
            <label>
              {t('admin.reviews.scoreLabel', 'Score, points (0–{{max}})', { max: open.maxScore ?? 0 })}
              <input defaultValue="" max={open.maxScore ?? 0} min={0} ref={scoreRef} required step={1} type="number" />
            </label>
            <label>
              {t('admin.reviews.commentLabel', 'Comment to the learner')}
              <textarea maxLength={4000} placeholder={t('admin.reviews.commentPlaceholder', 'What went well and what to improve')} ref={commentRef} rows={3} />
            </label>
            {returnError && <p className="rv-note rv-note--error" role="alert">{t('admin.reviews.returnNeedComment', 'To send the answer back, write what to improve in the comment.')}</p>}
            <div className="rv-dialog__foot">
              <Button onClick={() => setOpen(null)} type="button" variant="secondary">{t('admin.reviews.cancel', 'Cancel')}</Button>
              {open.source === 'assessment' && open.canReturn && (
                <Button disabled={busy} onClick={() => void returnForRework()} type="button" variant="secondary">{t('admin.reviews.returnButton', 'Return for rework')}</Button>
              )}
              <Button disabled={busy} type="submit" variant="primary">{t('admin.reviews.save', 'Save score')}</Button>
            </div>
          </form>
        )}
      </Dialog>
    </div>
  );
}

export function AdminReviewsPage() {
  const { t } = useTranslation();
  const navItems: AdminNavItem[] = [
    { label: t('admin.navLink', 'Admin'), href: '/admin' },
    { label: t('admin.reviews.title', 'Review of works'), href: '/admin/reviews', isCurrent: true },
  ];
  return (
    <AdminPageLayout brandLabel={t('admin.navLink', 'Admin')} sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')} navItems={navItems}>
      <AdminPageHeader
        eyebrow={t('admin.reviews.eyebrow', 'Management')}
        title={t('admin.reviews.title', 'Review of works')}
        subtitle={t('admin.reviews.subtitle', 'Free-text test answers and submitted checklists that wait for your decision.')}
      />
      <ReviewQueueContent />
    </AdminPageLayout>
  );
}

export function InstructorReviewsPage(): ReactNode {
  const { t } = useTranslation();
  return (
    <InstructorPageLayout>
      <h1>{t('admin.reviews.title', 'Review of works')}</h1>
      <ReviewQueueContent />
    </InstructorPageLayout>
  );
}
