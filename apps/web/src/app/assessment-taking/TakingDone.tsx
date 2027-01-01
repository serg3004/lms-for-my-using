import type { CSSProperties } from 'react';
import { AttemptFeedback } from '../../features/assessment-feedback/AttemptFeedback.js';
import type { AssessmentSummary } from '../../shared/apiClient.js';
import { assessmentTokenQuery } from '../../shared/api/assessments.js';
import { plainText, RichText } from '../../shared/RichText.js';
import { AnswerStatusList, AttemptSummary } from './AttemptSummary.js';
import { ResultBreakdown } from './ResultBreakdown.js';
import type { SubmitState, TakingResult } from './types.js';
import type { Taking } from './useTaking.js';

type Done = Extract<SubmitState, { status: 'done' }>;
type Props = { q: Taking; done: Done; assessment: AssessmentSummary; backLink: string; style: CSSProperties | undefined };

const retryClass = 'learner-btn learner-btn--secondary';

/** PR 540: a survey has no score and no verdict, so the employee only sees that the answers are in. */
function SurveyDone({ q, assessment, style }: Props) {
  const { t, preview } = q;
  return <div className="learner-quiz" style={style}>
    {!preview && <nav className="learner-breadcrumb">
      <a href="/learn/assessments">{t('assessments.navLink')}</a>
      <span>›</span>
      <span>{assessment.title}</span>
    </nav>}
    <div className="learner-quiz__result-banner learner-quiz__result-banner--passed" role="status">
      <span className="learner-quiz__result-label">{t('assessments.survey.thanks')}</span>
    </div>
    <div className="learner-quiz__result-actions">
      {!preview && <a className="learner-btn learner-btn--primary" href="/learn/assessments">{t('assessments.survey.toList')}</a>}
      {preview && <button className={retryClass} type="button" onClick={q.restartPreview}>{t('assessments.retryBtn')}</button>}
    </div>
  </div>;
}

/** Answers wait for a person to check them. */
function PendingReview({ q, done, style }: Props) {
  const { t, preview } = q;
  const { result } = done;
  return <div className="learner-quiz" style={style}>
    <AttemptSummary result={result}>
      {result.id && !preview && <a className="learner-btn learner-btn--primary" href={`/learn/attempts/${result.id}`}>{t('assessments.attemptsHistoryReview')}</a>}
      {!preview && <a className={retryClass} href="/learn/assessments">{t('assessments.toTestList')}</a>}
      {preview && <button className={retryClass} type="button" onClick={q.restartPreview}>{t('assessments.retryBtn')}</button>}
    </AttemptSummary>
    <AnswerStatusList result={result} />
    {!preview && result.id && <AttemptFeedback attemptId={result.id} />}
  </div>;
}

const message = (value: string | null | undefined, fallback: string) => plainText(value ?? '') ? <RichText value={value ?? ''} /> : fallback;

function ScoreBanner({ q, result }: { q: Taking; result: TakingResult }) {
  const { t } = q;
  return <div className={`learner-quiz__result-banner ${result.passed ? 'learner-quiz__result-banner--passed' : 'learner-quiz__result-banner--failed'}`}>
    <span className="learner-quiz__result-label">
      {result.passed ? message(result.assessment.passMessage, t('assessments.resultPassed')) : message(result.assessment.failMessage, t('assessments.resultFailed'))}
    </span>
    <span className="learner-quiz__result-score">
      {t('assessments.resultScore', { score: result.score, maxScore: result.maxScore, percentage: result.percentage })}
    </span>
    {result.effectiveResult && <span>
      {t('assessments.policy.effective', { policy: t(`assessments.policy.${result.effectiveResult.policy}`), percentage: result.effectiveResult.percentage })}
    </span>}
    <span className="learner-quiz__result-passing">
      {t('assessments.resultPassingScore', { score: result.assessment.passingScore })}
    </span>
  </div>;
}

/** The certificate or the way back, and another attempt after a fail. */
function ScoreActions({ q, done, backLink }: Props) {
  const { t, preview } = q;
  const retry = () => { if (preview) q.restartPreview(); else window.location.assign(backLink + '/take' + assessmentTokenQuery(q.token)); };
  const main = done.certificateId
    ? <a className="learner-btn learner-btn--primary" href={`/learn/certificates/${encodeURIComponent(done.certificateId)}`}>{t('assessments.viewCertificate')}</a>
    : <a className="learner-btn learner-btn--primary" href={backLink}>{t('assessments.backToAssessment')}</a>;
  return <div className="learner-quiz__result-actions">
    {!preview && main}
    {preview || !done.result.passed ? <button className={retryClass} type="button" onClick={retry}>{t('assessments.retryBtn')}</button> : null}
  </div>;
}

function ScoreResult(props: Props) {
  const { q, done, assessment, backLink, style } = props;
  const { t, preview } = q;
  const { result } = done;
  return <div className="learner-quiz" style={style}>
    {!preview && <nav className="learner-breadcrumb">
      <a href="/learn/assessments">{t('assessments.navLink')}</a>
      <span>›</span>
      <a href={backLink}>{assessment.title}</a>
    </nav>}
    <ScoreBanner q={q} result={result} />
    <ResultBreakdown answers={result.answers} />
    {/* PR 544: the short form about the test; it never changes the result above. */}
    {!preview && result.id && <AttemptFeedback attemptId={result.id} />}
    <ScoreActions {...props} />
  </div>;
}

export function TakingDone(props: Props) {
  if (props.assessment.mode === 'survey') return <SurveyDone {...props} />;
  if (props.done.result.status === 'pending_review') return <PendingReview {...props} />;
  return <ScoreResult {...props} />;
}
