import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router-dom';

import { AdminPageLayout } from '../../shared/adminPage.js';
import { apiDownloadRequest, apiRequest } from '../../shared/apiClient.js';
import { saveFile } from '../../shared/saveFile.js';
import { Card, PageState } from '../../shared/ui.js';
import { useAsyncData } from '../../shared/useAsyncData.js';

type Value = string | boolean | null;
export type AttemptReportData = {
  attempt: {
    id: string; status: string; passed: boolean; score: number; maxScore: number; percentage: number; startedAt: string; completedAt: string | null;
    durationSeconds: number | null; correct: number; total: number; passingScore: number; number: number; of: number;
    leaves?: { count: number; seconds: number } | null;
  };
  assessment: { id: string; title: string };
  employee: { id: string; name: string; email: string; department: string | null };
  organization: { name: string };
  scoring: 'all_or_nothing' | 'partial';
  changedSince: boolean;
  limit?: { maxAttempts: number; extraAttempts: number } | null;
  questions: {
    id: string; number: number; type: string; title: string; text: string | null; points: number; score: number;
    status: 'correct' | 'partial' | 'incorrect' | 'pending';
    options: { id: string; text: string | null; correct: boolean; selected: boolean }[];
    rows: { index: number; label: string | null; given: Value; expected: Value; right: boolean | null }[];
    comment: string | null;
  }[];
};

const cell = { padding: '6px 8px', textAlign: 'left', verticalAlign: 'top', overflowWrap: 'anywhere' } as const;
const tone = { correct: 'var(--color-success)', partial: 'var(--color-warning)', incorrect: 'var(--color-danger)', pending: 'var(--color-warning)' } as const;

/** The same report as a file, in the language of the interface. */
function PdfDownload({ attemptId }: { attemptId: string }) {
  const { t, i18n } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function savePdf() {
    setBusy(true);
    setFailed(false);
    try {
      const language = (i18n.resolvedLanguage ?? 'en').split('-')[0]!;
      const locale = ['ru', 'kk', 'zh'].includes(language) ? language : 'en';
      const file = await apiDownloadRequest(`/attempts/${encodeURIComponent(attemptId)}/report/pdf?${new URLSearchParams({ locale })}`);
      saveFile(file.blob, file.filename ?? 'attempt-report.pdf');
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className="ds-button ds-button--primary" style={{ minHeight: 44 }} disabled={busy} onClick={() => void savePdf()}>{t('attemptReport.pdf')}</button>
      {failed && <span role="alert">{t('attemptReport.pdfError')}</span>}
    </>
  );
}

/** Stage 28.10: the administrator or the author gives this person one more attempt of the test. */
function ExtraAttempt({ attemptId, limit }: { attemptId: string; limit: AttemptReportData['limit'] }) {
  const { t } = useTranslation();
  const [granted, setGranted] = useState<number | null>(null);
  const [state, setState] = useState<'idle' | 'busy' | 'error'>('idle');
  if (!limit) return null;
  const extra = granted ?? limit.extraAttempts;

  async function grant() {
    setState('busy');
    try {
      const answer = await apiRequest<{ extraAttempts: number }>(`/attempts/${encodeURIComponent(attemptId)}/extra-attempt`, { method: 'POST' });
      setGranted(answer.extraAttempts);
      setState('idle');
    } catch {
      setState('error');
    }
  }

  return (
    <>
      <button type="button" className="ds-button ds-button--secondary" style={{ minHeight: 44 }} disabled={state === 'busy'} onClick={() => void grant()}>{t('attemptReport.grant')}</button>
      {extra > 0 ? <span role="status">{t('attemptReport.granted', { count: extra })}</span> : null}
      {state === 'error' && <span role="alert">{t('attemptReport.grantError')}</span>}
    </>
  );
}

/** Stage 28.11: returns to the page during the test, only for a test that records them. */
function leaveFacts(leaves: { count: number; seconds: number } | null | undefined, label: (key: string, values?: Record<string, unknown>) => string): [string, string][] {
  return leaves ? [[label('leaves'), `${leaves.count} · ${label('minutes', { minutes: Math.floor(leaves.seconds / 60), seconds: leaves.seconds % 60 })}`]] : [];
}

/**
 * PR 571: the report of one attempt of an employee: the header with the numbers of the attempt, then every question as the
 * employee saw it, with the right answer next to the given one. It is open to the administrator, the creator of the test and
 * the instructors of its course; the server answers "not found" to everyone else.
 */
export function AttemptReport({ attemptId }: { attemptId: string }) {
  const { t, i18n } = useTranslation();
  const label = (key: string, options?: Record<string, unknown>) => t(`attemptReport.${key}`, options);
  const error = label('error');
  const report = useAsyncData((signal) => apiRequest<AttemptReportData>(`/attempts/${encodeURIComponent(attemptId)}/report`, { signal }),
    [attemptId], { error, unauthenticated: error });

  if (report.state.status === 'loading') return <PageState variant="loading" message={t('assessments.loading')} />;
  if (report.state.status !== 'loaded') {
    return <PageState variant="error" message={report.state.message}
      action={<button type="button" onClick={() => void report.reload()}>{t('assessmentAnalytics.retry')}</button>} />;
  }
  const { attempt, employee, assessment } = report.state.data;
  const data = report.state.data;
  const date = (value: string | null) => value ? new Intl.DateTimeFormat(i18n.resolvedLanguage ?? 'en', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value)) : '—';
  const show = (value: Value) => value === null || value === '' ? '—' : typeof value === 'boolean' ? label(value ? 'yes' : 'no') : value;
  const duration = attempt.durationSeconds === null ? '—' : label('minutes', { minutes: Math.floor(attempt.durationSeconds / 60), seconds: attempt.durationSeconds % 60 });
  const status = attempt.status === 'pending_review' ? 'review' : attempt.passed ? 'passed' : 'failed';
  const facts: [string, string][] = [
    [label('employee'), employee.name || employee.email], [label('department'), employee.department ?? '—'], [label('test'), assessment.title],
    [label('attempt'), label('attemptOf', { number: attempt.number, of: attempt.of })], [label('date'), date(attempt.completedAt ?? attempt.startedAt)], [label('statusLabel'), label(status)],
    [label('percent'), `${attempt.percentage}%`], [label('passing'), `${attempt.passingScore}%`], [label('score'), `${attempt.score} / ${attempt.maxScore}`], [label('time'), duration],
    [label('scoring'), label(data.scoring === 'partial' ? 'partial' : 'allOrNothing')], ...leaveFacts(attempt.leaves, label),
  ];

  return <section style={{ display: 'grid', gap: 16, minWidth: 0 }} data-testid="attempt-report">
    <Card>
      <div style={{ display: 'grid', gap: 12 }}>
        <dl style={{ margin: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,240px),1fr))', gap: 8 }}>
          {facts.map(([name, value]) => <div key={name} style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
            <dt style={{ color: 'var(--color-text-muted)', fontSize: 13 }}>{name}</dt><dd style={{ margin: 0, fontWeight: 600 }}>{value}</dd>
          </div>)}
        </dl>
        <p style={{ margin: 0, fontWeight: 600 }} data-testid="attempt-report-correct">{label('correct', { correct: attempt.correct, total: attempt.total })}</p>
        {data.changedSince && <p role="note" style={{ margin: 0, color: 'var(--color-warning-text)' }}>{label('changed')}</p>}
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
          <PdfDownload attemptId={attemptId} />
          <ExtraAttempt attemptId={attemptId} limit={data.limit} />
        </div>
      </div>
    </Card>
    {!data.questions.length && <PageState variant="info" message={label('noQuestions')} />}
    {data.questions.map((question) => <Card key={question.id}>
      <div style={{ display: 'grid', gap: 10, minWidth: 0 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between', alignItems: 'baseline' }}>
          <h3 style={{ margin: 0, fontSize: 18, overflowWrap: 'anywhere', minWidth: 0 }}>{question.number}. {question.title}</h3>
          <strong style={{ color: tone[question.status] }}>{label(`status.${question.status}`)} · {label('points', { score: question.score, max: question.points })}</strong>
        </div>
        <small style={{ color: 'var(--color-text-muted)' }}>{label(`type.${question.type}`)}</small>
        {question.text && <p style={{ margin: 0, overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }}>{question.text}</p>}
        {question.options.length > 0 && <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: 6 }}>
          {question.options.map((option) => <li key={option.id} style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'baseline', justifyContent: 'space-between', minWidth: 0 }}>
            <span style={{ overflowWrap: 'anywhere', fontWeight: option.selected ? 700 : 400, color: option.selected && !option.correct ? 'var(--color-danger)' : undefined }}>{option.text || '—'}</span>
            <span style={{ display: 'flex', gap: 8, fontSize: 13, fontWeight: 600 }}>
              {option.correct && <span style={{ color: 'var(--color-success)' }}>{label('right')}</span>}
              {option.selected && <span style={{ color: option.correct ? 'var(--color-success)' : 'var(--color-danger)' }}>{label('chosen')}</span>}
            </span>
          </li>)}
        </ul>}
        {question.rows.length > 0 && <div style={{ overflowX: 'auto' }}>
          <table style={{ borderCollapse: 'collapse', minWidth: 280, width: '100%' }}>
            <thead><tr>
              <th style={cell} scope="col">{question.rows.some((row) => row.label) ? label('item') : '#'}</th>
              <th style={cell} scope="col">{label('given')}</th><th style={cell} scope="col">{label('expected')}</th>
            </tr></thead>
            <tbody>{question.rows.map((row) => <tr key={row.index}>
              <td style={cell}>{row.label ?? row.index}</td>
              <td style={{ ...cell, fontWeight: 600, color: row.right === false ? 'var(--color-danger)' : row.right ? 'var(--color-success)' : undefined }}>
                {row.given === null || row.given === '' ? label('noAnswer') : show(row.given)}
              </td>
              <td style={cell}>{show(row.expected)}</td>
            </tr>)}</tbody>
          </table>
        </div>}
        {question.comment && <p style={{ margin: 0, color: 'var(--color-text-muted)', overflowWrap: 'anywhere' }}>{label('comment')}: {question.comment}</p>}
      </div>
    </Card>)}
  </section>;
}

export function AdminAttemptReportPage() {
  const { t } = useTranslation();
  const { attemptId } = useParams();
  return <AdminPageLayout brandLabel={t('admin.navLink')} sidebarLabel={t('admin.navLink')} navItems={[
    { label: t('admin.assessmentBuilder.title'), href: '/admin/assessments' },
  ]}>
    <section style={{ display: 'grid', gap: 16 }}>
      <header><h1 style={{ margin: 0, fontSize: 'clamp(28px,4vw,36px)' }}>{t('attemptReport.title')}</h1></header>
      <Link to="/admin/assessments/analytics" style={{ justifySelf: 'start' }}>{t('attemptReport.back')}</Link>
      {attemptId && <AttemptReport attemptId={attemptId} />}
    </section>
  </AdminPageLayout>;
}
