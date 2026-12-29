import { SignatureBlock } from '../../shared/SignatureBlock.js';
import { RichText } from '../../shared/RichText.js';
import { checklistLabel } from '@lms/shared/checklist-numbering';
import { RichDescription } from '../../shared/RichDescription.js';
import { isCustomFeedback } from '@lms/shared/checklist-feedback';
import { FeedbackReadOnly } from '../checklist-feedback/FeedbackFields.js';
import type { ReactNode } from 'react';
import type { TFunction } from 'i18next';
import { useProtectedImage } from '../../shared/useProtectedImage.js';
import { getChecklistItemPhotoBlob } from '../../shared/api/checklists.js';
import type { ChecklistInstanceReport, ChecklistReportHighlight, ChecklistReportPerson, ChecklistSessionReport } from '../../shared/api/types.js';
import { formatDate } from '../../shared/formatDate.js';
import { formatParticipantName } from './domain.js';
import { ReportVoicePlayer, ReportVoiceProvider } from './ReportVoice.js';

/**
 * PR 371: the summary and criteria tabs of the session report. Everything shown here comes from the
 * server report (PR 370): scores, percentages, numbering and the ready fill/text colours. Nothing is
 * calculated or coloured on the client. Colour is never the only carrier of meaning: every highlighted
 * row also carries a symbol and a text label. Colours are applied as inline values, not CSS classes.
 */

/** PR 478: the report of a self-filled check has no session and no observer, but is otherwise the same object. */
type Report = ChecklistSessionReport | ChecklistInstanceReport;
type ReportCriterion = Report['criteria'][number];

const muted = { color: 'var(--color-text-muted)', fontSize: 13 } as const;
const gridColumns = (min: number) => ({ display: 'grid', gridTemplateColumns: `repeat(auto-fit, minmax(${min}px, 1fr))`, gap: 12 }) as const;

/** The painted look of one highlighted row: soft fill, readable text and a coloured stripe on the left. */
export function highlightedRowStyle(color: ChecklistReportHighlight | null) {
  if (!color) return { border: '1px solid var(--color-border)' };
  return {
    background: color.light.fill,
    color: color.light.text,
    border: '1px solid var(--color-border)',
    borderLeft: `6px solid ${color.color}`,
  };
}

export type CriterionStatus = 'full' | 'partial' | 'zero' | 'skipped' | 'unanswered';

export function criterionStatus(criterion: Pick<ReportCriterion, 'state' | 'score' | 'maxScore'>): CriterionStatus {
  if (criterion.state === 'skipped') return 'skipped';
  if (criterion.state !== 'answered') return 'unanswered';
  const score = criterion.score ?? 0;
  if (score <= 0) return 'zero';
  return criterion.maxScore !== null && score >= criterion.maxScore ? 'full' : 'partial';
}

const STATUS_SYMBOL: Record<CriterionStatus, string> = { full: '✓', partial: '⚠', zero: '✕', skipped: '–', unanswered: '•' };

function statusLabel(status: CriterionStatus, t: TFunction) {
  if (status === 'full') return t('admin.checklists.report.statusFull', 'Full score');
  if (status === 'partial') return t('admin.checklists.report.statusPartial', 'Partial score');
  if (status === 'zero') return t('admin.checklists.report.statusZero', 'No points');
  if (status === 'skipped') return t('admin.checklists.report.criterionSkipped', 'Skipped');
  return t('admin.checklists.report.criterionUnanswered', 'No answer');
}

function personLine(person: ChecklistReportPerson) {
  const name = formatParticipantName(person);
  return person.department ? `${name}, ${person.department.name}` : name;
}

function formatPeriod(start: string | null, end: string | null, timeZone: string) {
  const options = { dateStyle: 'medium', timeStyle: 'short', timeZone } as const;
  if (start && end) return `${formatDate(start, undefined, options)} — ${formatDate(end, undefined, options)}`;
  if (start) return formatDate(start, undefined, options);
  return '—';
}

function Card({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <div className="admin-card" style={{ marginBottom: 16 }}>
      {title && <h3 style={{ marginTop: 0 }}>{title}</h3>}
      {children}
    </div>
  );
}

/** Big result figure: the arc is drawn in the range colour chosen by the owner, the numbers stay as text. */
function ResultArc({ percentage, color }: { percentage: number | null; color: ChecklistReportHighlight | null }) {
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  const filled = percentage === null ? 0 : (Math.min(100, Math.max(0, percentage)) / 100) * circumference;
  return (
    <svg aria-hidden height={104} viewBox="0 0 104 104" width={104}>
      <circle cx={52} cy={52} fill="none" r={radius} stroke="#e3e8ef" strokeWidth={10} />
      {percentage !== null && (
        <circle
          cx={52} cy={52} fill="none" r={radius} stroke={color?.color ?? 'var(--color-text-muted)'} strokeDasharray={`${filled} ${circumference}`}
          strokeLinecap="round" strokeWidth={10} transform="rotate(-90 52 52)"
        />
      )}
      <text dominantBaseline="central" fill="currentColor" fontSize={22} fontWeight={700} textAnchor="middle" x={52} y={52}>
        {percentage === null ? '—' : `${percentage}%`}
      </text>
    </svg>
  );
}

export function ReportHeader({ report, t }: { report: Report; t: TFunction }) {
  const { header } = report;
  return (
    <Card>
      <dl style={{ ...gridColumns(240), margin: 0 }}>
        <div>
          <dt style={muted}>{t('admin.checklists.report.periodActual', 'Actual period')}</dt>
          <dd style={{ margin: '4px 0 0', fontWeight: 600 }}>{formatPeriod(header.startedAt, header.completedAt, header.timezone)}</dd>
        </div>
        {report.sessionId !== null && (
          <div>
            <dt style={muted}>{t('admin.checklists.report.periodPlanned', 'Planned period')}</dt>
            <dd style={{ margin: '4px 0 0', fontWeight: 600 }}>{formatPeriod(header.scheduledStart, header.scheduledEnd, header.timezone)}</dd>
          </div>
        )}
        <div>
          <dt style={muted}>{t('admin.checklists.sessions.columns.learner', 'Employee')}</dt>
          <dd style={{ margin: '4px 0 0', fontWeight: 600 }}>{personLine(header.learner)}</dd>
        </div>
        {header.observer && (
          <div>
            <dt style={muted}>{t('admin.checklists.sessions.columns.observer', 'Observer')}</dt>
            <dd style={{ margin: '4px 0 0', fontWeight: 600 }}>{personLine(header.observer)}</dd>
          </div>
        )}
        <div>
          <dt style={muted}>{t('admin.checklists.report.timezone', 'Time zone')}</dt>
          <dd style={{ margin: '4px 0 0', fontWeight: 600 }}>{header.timezone}</dd>
        </div>
      </dl>
    </Card>
  );
}

export function ReportTotal({ summary, t }: { summary: NonNullable<Report['summary']>; t: TFunction }) {
  if (summary.scoringMode === 'none') {
    return (
      <Card>
        <p style={{ ...muted, margin: 0 }}>{t('admin.checklists.report.finalResult', 'Final result')}</p>
        <p style={{ margin: '6px 0', fontSize: 22, fontWeight: 700, color: 'var(--color-text)' }}>{t('checklists.finishedNoPoints', 'Completed')}</p>
        <p style={{ margin: 0, fontWeight: 600 }}>
          {t('admin.checklists.report.answeredOfTotal', '{{answered}} of {{total}} criteria', { answered: summary.answeredCount, total: summary.criteriaCount - summary.skippedCount })}
        </p>
      </Card>
    );
  }
  const allSkipped = summary.criteriaCount > 0 && summary.answeredCount === 0 && summary.skippedCount === summary.criteriaCount;
  return (
    <Card>
      <div style={{ display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
        <ResultArc color={summary.color} percentage={summary.scored ? summary.percentage : null} />
        <div>
          <p style={{ ...muted, margin: 0 }}>{t('admin.checklists.report.finalResult', 'Final result')}</p>
          {summary.scored && summary.percentage !== null ? (
            <p style={{ margin: '6px 0', fontSize: 22, fontWeight: 700, color: 'var(--color-text)' }}>
              {t('admin.checklists.report.totalLine', '{{percent}}% — {{earned}} of {{max}} points across {{count}} criteria', {
                percent: summary.percentage, earned: summary.totalScore, max: summary.maxScore, count: summary.criteriaCount,
              })}
            </p>
          ) : (
            <p style={{ margin: '6px 0', fontSize: 22, fontWeight: 700, color: 'var(--color-text)' }}>
              {allSkipped ? t('admin.checklists.report.notScoredAllSkipped', 'Not scored (all skipped)') : '—'}
            </p>
          )}
          {summary.scored && summary.passed !== null && (
            <p style={{ margin: 0, fontWeight: 600 }}>{summary.passed ? t('checklists.passed', 'Passed') : t('checklists.notPassed', 'Not passed')}</p>
          )}
        </div>
      </div>
    </Card>
  );
}

/** PR 512: the recordings of the three closing texts, under the feedback. */
function ReportFeedbackVoice({ report, t }: { report: Report; t: TFunction }) {
  const voice = report.feedbackVoice;
  if (!voice || !(voice.strengths || voice.developmentAreas || voice.nextSteps)) return null;
  const fields: Array<['strengths' | 'developmentAreas' | 'nextSteps', string]> = [
    ['strengths', t('checklistSessions.conduct.strengths', 'Strengths')],
    ['developmentAreas', t('checklistSessions.conduct.developmentAreas', 'Development areas')],
    ['nextSteps', t('checklistSessions.conduct.nextSteps', 'Next steps')],
  ];
  return (
    <ReportVoiceProvider active instanceId={report.instanceId}>
      <Card title={t('admin.checklists.report.feedbackVoiceTitle', 'Voice recordings of the feedback')}>
        {fields.filter(([field]) => voice[field]).map(([field, label]) => (
          <div key={field}>
            <strong style={muted}>{label}</strong>
            <ReportVoicePlayer field={field} instanceId={report.instanceId} itemId={null} place="summary" t={t} />
          </div>
        ))}
      </Card>
    </ReportVoiceProvider>
  );
}

function ReportFeedback({ feedback, t }: { feedback: NonNullable<Report['feedback']>; t: TFunction }) {
  const entries: Array<[string, string | null]> = [
    [t('checklistSessions.conduct.strengths', 'Strengths'), feedback.strengths],
    [t('checklistSessions.conduct.developmentAreas', 'Development areas'), feedback.developmentAreas],
    [t('admin.checklists.report.feedbackComment', 'Comment'), feedback.comment],
  ];
  return (
    <Card title={t('admin.checklists.report.feedbackTitle', 'Feedback')}>
      <dl style={{ ...gridColumns(220), margin: 0 }}>
        {entries.map(([label, value]) => (
          <div key={label}>
            <dt style={muted}>{label}</dt>
            <dd style={{ margin: '4px 0 0', fontWeight: 600 }}><RichText value={value || '—'} /></dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

export function ReportGroups({ groups, showNumbering, t }: { showNumbering?: boolean; groups: Report['groups']; t: TFunction }) {
  if (groups.length === 0) return null;
  return (
    <Card title={t('admin.checklists.report.groupsTitle', 'Results by criteria group')}>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 10 }}>
        {groups.map((group) => (
          <li key={group.id ?? group.number} style={{ ...highlightedRowStyle(group.color), borderRadius: 10, padding: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
              <strong><RichText value={checklistLabel(group.title, group.number ? `${group.number}.` : '', showNumbering)} /></strong>
              <span>
                {group.percentage === null
                  ? t('admin.checklists.report.groupNotScored', 'Not scored')
                  : t('admin.checklists.report.groupScore', '{{percent}}% — {{earned}} of {{max}}', { percent: group.percentage, earned: group.score, max: group.maxScore })}
              </span>
            </div>
            <div aria-hidden style={{ background: 'var(--color-surface)', borderRadius: 4, height: 8, marginTop: 8, overflow: 'hidden' }}>
              <div style={{ background: group.color?.color ?? 'var(--color-text-muted)', height: '100%', width: `${group.percentage ?? 0}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function ReportSummary({ report, t }: { report: Report; t: TFunction }) {
  return (
    <>
      <ReportHeader report={report} t={t} />
      {report.generalInfo.length > 0 && (
        <Card title={t('checklistSessions.conduct.contextTitle', 'General information')}>
          <dl style={{ ...gridColumns(220), margin: 0 }}>
            {report.generalInfo.map((field) => (
              <div key={field.id}>
                <dt style={muted}><RichText value={field.label} /></dt>
                <dd style={{ margin: '4px 0 0', fontWeight: 600 }}><RichText value={field.value || '—'} /></dd>
              </div>
            ))}
          </dl>
        </Card>
      )}
      {!report.visible || !report.summary ? (
        <Card>
          <p style={{ margin: 0 }}>{t('admin.checklists.report.hiddenResult', 'The result will be shown once the feedback rules allow it.')}</p>
        </Card>
      ) : (
        <>
          {report.header.status !== 'completed' && (
            <p style={{ ...muted, margin: '0 0 12px' }}>{t('admin.checklists.report.notFinished', 'The session is not finished yet: the result is not final.')}</p>
          )}
          {report.checklist.description && <p><RichDescription value={report.checklist.description} /></p>}
          <ReportTotal summary={report.summary} t={t} />
          {report.feedbackForm && isCustomFeedback(report.feedbackForm.layout) ? <div className="admin-card"><FeedbackReadOnly config={report.feedbackForm} answers={report.feedbackForm.answers} t={t} /></div> : report.feedback && <ReportFeedback feedback={report.feedback} t={t} />}
          <ReportFeedbackVoice report={report} t={t} />
          {report.summary?.scoringMode !== 'none' && <ReportGroups groups={report.groups} showNumbering={report.checklist.showNumbering} t={t} />}{report.signature && <SignatureBlock signature={report.signature.image} signerName={report.signature.signerName} signedAt={report.signature.signedAt} />}
        </>
      )}
    </>
  );
}

/** Thumbnail of the criterion's photo; the signed link is requested once the row is shown. */
function CriterionPhoto({ instanceId, itemId, fileName, t }: { instanceId: string; itemId: string; fileName: string | null; t: TFunction }) {
  const { url } = useProtectedImage(() => getChecklistItemPhotoBlob(instanceId, itemId), `${instanceId}:${itemId}`);
  const label = t('admin.checklists.report.photoOpen', 'Open photo');
  if (!url) return <span style={{ fontSize: 12 }}>{fileName ?? label}</span>;
  return (
    <a href={url} rel="noreferrer" target="_blank" title={label}>
      <img alt={fileName ?? label} height={48} src={url} style={{ borderRadius: 6, objectFit: 'cover' }} width={64} />
    </a>
  );
}

export function ReportCriteria({ report, t }: { report: Report; t: TFunction }) {
  if (!report.visible) {
    return <p>{t('admin.checklists.report.hiddenResult', 'The result will be shown once the feedback rules allow it.')}</p>;
  }
  if (report.criteria.length === 0) return <p>{t('admin.checklists.report.criteriaEmpty', 'This checklist has no criteria.')}</p>;

  // PR 478: a report without a summary is a check that is not completed yet: answers only, no points.
  const withoutPoints = report.summary === null || report.summary.scoringMode === 'none';
  const groupTitles = new Map(report.groups.map((group) => [group.id, checklistLabel(group.title, group.number ? `${group.number}.` : '', report.checklist.showNumbering)]));
  let previousGroup: string | null | undefined;
  const rows: ReactNode[] = [];
  for (const criterion of report.criteria) {
    if (criterion.groupId !== previousGroup) {
      previousGroup = criterion.groupId;
      if (criterion.groupId !== null) {
        rows.push(
          <tr key={`group-${criterion.groupId}`}>
            <th colSpan={4} scope="colgroup" style={{ textAlign: 'left', padding: '12px 8px 4px' }}><RichText value={groupTitles.get(criterion.groupId) ?? ''} /></th>
          </tr>,
        );
      }
    }
    // PR 416: a sheet without points has no score, so an answered row says "Answered" rather than "No points".
    const status = withoutPoints && criterion.state === 'answered' ? ('full' as const) : criterionStatus(criterion);
    const answerLabel = criterion.state === 'answered' ? t('admin.checklists.report.criterionAnswered', 'Answered') : statusLabel(status, t);
    const fill = criterion.color ? { background: criterion.color.light.fill, color: criterion.color.light.text } : {};
    const cell = { padding: 8, verticalAlign: 'top', ...fill } as const;
    rows.push(
      <tr key={criterion.id}>
        <td style={{ ...cell, borderLeft: `6px solid ${criterion.color?.color ?? 'var(--color-border)'}` }}>
          {report.checklist.showNumbering !== false && criterion.number && <><strong>{checklistLabel('', criterion.number, true, '')}</strong>{' '}</>}<span><RichText value={criterion.text} /></span>
          {criterion.description && <p><RichDescription value={criterion.description} /></p>}
        </td>
        <td style={{ ...cell, whiteSpace: 'nowrap' }}>
          <span aria-hidden>{STATUS_SYMBOL[status]} </span>
          {withoutPoints ? (
            <span>{answerLabel}</span>
          ) : (
            <>
              {criterion.score === null || criterion.maxScore === null
                ? statusLabel(status, t)
                : t('admin.checklists.report.scoreOf', '{{earned}} of {{max}}', { earned: criterion.score, max: criterion.maxScore })}
              <span style={{ display: 'block', fontSize: 12 }}>{statusLabel(status, t)}</span>
            </>
          )}
        </td>
        <td style={cell}>{criterion.levelLabel ?? '—'}{criterion.levelDescription && <p><RichDescription value={criterion.levelDescription} /></p>}</td>
        <td style={cell}>
          {criterion.comment ? <RichText value={criterion.comment} /> : criterion.voice ? null : '—'}
          <ReportVoicePlayer instanceId={report.instanceId} itemId={criterion.id} place="answer" t={t} />
          <ReportVoicePlayer instanceId={report.instanceId} itemId={criterion.id} place="reviewer_comment" t={t} />
          {criterion.photo && (
            <div style={{ marginTop: 6 }}>
              <CriterionPhoto fileName={criterion.photo.fileName} instanceId={report.instanceId} itemId={criterion.id} t={t} />
            </div>
          )}
        </td>
      </tr>,
    );
  }

  return (
    <ReportVoiceProvider active={report.criteria.some((criterion) => criterion.voice)} instanceId={report.instanceId}>
    <div style={{ overflowX: 'auto' }}>
      <table style={{ borderCollapse: 'separate', borderSpacing: '0 6px', width: '100%' }}>
        <thead>
          <tr style={{ textAlign: 'left' }}>
            <th scope="col" style={{ padding: 8 }}>{t('admin.checklists.report.columnCriterion', 'Criterion')}</th>
            <th scope="col" style={{ padding: 8 }}>{t('admin.checklists.report.columnScore', 'Score')}</th>
            <th scope="col" style={{ padding: 8 }}>{t('admin.checklists.report.columnLevel', 'Scale level')}</th>
            <th scope="col" style={{ padding: 8 }}>{t('admin.checklists.report.columnComment', 'Comment')}</th>
          </tr>
        </thead>
        <tbody>{rows}</tbody>
      </table>
    </div>
    </ReportVoiceProvider>
  );
}
