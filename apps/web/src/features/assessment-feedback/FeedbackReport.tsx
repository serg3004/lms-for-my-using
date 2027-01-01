import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { FeedbackAnswers } from '@lms/shared/feedback-form';

import { Bar } from '../sheet-analytics/SheetAnalyticsDashboard.js';
import { apiRequest } from '../../shared/apiClient.js';
import { getAssessmentPath } from '../../shared/api/assessments.js';
import { Card, PageState } from '../../shared/ui.js';
import { useAsyncData } from '../../shared/useAsyncData.js';

export type FeedbackReportData = {
  assessment: { id: string; title: string };
  enabled: boolean;
  respondents: number;
  average: number | null;
  questions: {
    id: string; type: 'stars' | 'scale' | 'yes_no' | 'choice' | 'text'; text: string; answered: number; average: number | null; max: number | null;
    options: { key: string; label: string | null; count: number; percent: number }[];
    texts: { attemptId: string; name: string; text: string }[];
  }[];
  byDate: { date: string; count: number; average: number | null }[];
  byDepartment: { department: string | null; count: number; average: number | null }[];
  rows: { attemptId: string; userId: string; name: string; department: string | null; createdAt: string; answers: FeedbackAnswers }[];
};

const cell = { padding: '6px 8px', textAlign: 'left', verticalAlign: 'top', overflowWrap: 'anywhere' } as const;

/**
 * PR 544: the report of the feedback form, apart from the analytics of the test. The form is not anonymous, so the list
 * "who filled it in" names each person and opens their answers; the summary by department has no names.
 */
export function FeedbackReport({ assessmentId }: { assessmentId: string }) {
  const { t, i18n } = useTranslation();
  const label = (key: string, options?: Record<string, unknown>) => t(`assessmentFeedback.report.${key}`, options);
  const [open, setOpen] = useState<string | null>(null);
  const error = label('error');
  const report = useAsyncData((signal) => apiRequest<FeedbackReportData>(`${getAssessmentPath(assessmentId)}/feedback-report`, { signal }),
    [assessmentId], { error, unauthenticated: error });

  if (report.state.status === 'loading') return <PageState variant="loading" message={t('assessments.loading')} />;
  if (report.state.status !== 'loaded') {
    return <PageState variant="error" message={report.state.message}
      action={<button type="button" onClick={() => void report.reload()}>{t('assessmentAnalytics.retry')}</button>} />;
  }
  const data = report.state.data;
  const date = (value: string) => new Intl.DateTimeFormat(i18n.resolvedLanguage ?? 'en', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value));
  const answerText = (question: FeedbackReportData['questions'][number], value: FeedbackAnswers[string] | undefined) => {
    if (value === undefined) return label('noAnswer');
    if (question.type === 'yes_no') return label(value === true ? 'yes' : 'no');
    if (question.type === 'choice') {
      const text = (key: string) => question.options.find((option) => option.key === key)?.label ?? key;
      return (Array.isArray(value) ? value : [String(value)]).map(text).join('; ');
    }
    if (question.type === 'stars' || question.type === 'scale') return `${value}/${question.max}`;
    return String(value);
  };

  return <section style={{ display: 'grid', gap: 16, minWidth: 0 }} data-testid="feedback-report">
    <h2 style={{ margin: 0 }}>{label('title')}</h2>
    <p style={{ margin: 0 }}>{label('respondents', { count: data.respondents })}</p>
    {data.average !== null && <p style={{ margin: 0 }}><strong>{label('average', { value: data.average })}</strong></p>}
    <p style={{ margin: 0, color: 'var(--color-text-muted)' }}>{label('notAnonymous')}</p>
    {!data.enabled && <PageState variant="info" message={label('off')} />}
    {!data.respondents && <PageState variant="info" message={label('empty')} />}
    {data.respondents > 0 && <>
      {data.questions.map((question, index) => <Card key={question.id}>
        <div style={{ display: 'grid', gap: 12 }}>
          <h3 style={{ margin: 0, fontSize: 18, overflowWrap: 'anywhere' }}>{index + 1}. {question.text}</h3>
          <small>{label('answered', { count: question.answered })}{question.average !== null && ` · ${label('mean', { value: question.average, max: question.max })}`}</small>
          {question.options.map((option) => <Bar key={option.key} color="var(--color-primary)" value={option.percent} hint={String(option.count)}
            label={question.type === 'yes_no' ? label(option.key) : question.type === 'choice' ? option.label ?? '—' : option.key} />)}
          {question.type === 'text' && (question.texts.length ? <ul style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 6 }}>
            {question.texts.map((answer) => <li key={answer.attemptId} style={{ overflowWrap: 'anywhere' }}><strong>{answer.name}:</strong> {answer.text}</li>)}
          </ul> : <p style={{ margin: 0 }}>{label('noTexts')}</p>)}
        </div>
      </Card>)}

      <Card>
        <div style={{ display: 'grid', gap: 8, overflowX: 'auto' }}>
          <h3 style={{ margin: 0 }}>{label('byDate')}</h3>
          <table style={{ borderCollapse: 'collapse', minWidth: 280 }}>
            <thead><tr><th style={cell} scope="col">{label('date')}</th><th style={cell} scope="col">{label('count')}</th><th style={cell} scope="col">{label('rating')}</th></tr></thead>
            <tbody>{data.byDate.map((row) => <tr key={row.date}><td style={cell}>{row.date}</td><td style={cell}>{row.count}</td><td style={cell}>{row.average ?? '—'}</td></tr>)}</tbody>
          </table>
        </div>
      </Card>

      <Card>
        <div style={{ display: 'grid', gap: 8, overflowX: 'auto' }}>
          <h3 style={{ margin: 0 }}>{label('byDepartment')}</h3>
          <table style={{ borderCollapse: 'collapse', minWidth: 280 }}>
            <thead><tr><th style={cell} scope="col">{label('department')}</th><th style={cell} scope="col">{label('count')}</th><th style={cell} scope="col">{label('rating')}</th></tr></thead>
            <tbody>{data.byDepartment.map((row) => <tr key={row.department ?? ''}><td style={cell}>{row.department ?? label('noDepartment')}</td><td style={cell}>{row.count}</td><td style={cell}>{row.average ?? '—'}</td></tr>)}</tbody>
          </table>
        </div>
      </Card>

      <Card>
        <div style={{ display: 'grid', gap: 8 }}>
          <h3 style={{ margin: 0 }}>{label('who')}</h3>
          <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: 8 }}>
            {data.rows.map((row) => <li key={row.attemptId} style={{ display: 'grid', gap: 8, minWidth: 0 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}><strong>{row.name}</strong> · {row.department ?? label('noDepartment')} · {date(row.createdAt)}</span>
                <button type="button" className="ds-button ds-button--secondary" style={{ minHeight: 44 }} aria-expanded={open === row.attemptId}
                  aria-label={label(open === row.attemptId ? 'close' : 'open', { name: row.name })} onClick={() => setOpen(open === row.attemptId ? null : row.attemptId)}>{open === row.attemptId ? '−' : '+'}</button>
              </div>
              {open === row.attemptId && <dl style={{ margin: 0, display: 'grid', gap: 6 }}>
                {data.questions.map((question) => <div key={question.id} style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                  <dt style={{ fontWeight: 600 }}>{question.text}</dt><dd style={{ margin: 0 }}>{answerText(question, row.answers[question.id])}</dd>
                </div>)}
              </dl>}
            </li>)}
          </ul>
        </div>
      </Card>
    </>}
  </section>;
}
