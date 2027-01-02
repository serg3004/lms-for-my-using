import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { AssessmentAttemptResult } from '../../shared/apiClient.js';
import { RichText } from '../../shared/RichText.js';
import { ownAnswerText } from '../../features/longread-exercises/answer-text.js';
import { attemptMinutes, getAnswerOutcome, isManualAnswer } from './model.js';
import './attemptSummary.css';

type Verdict = 'pending' | 'passed' | 'failed';
/** The preview of the editor has no dates; a finished attempt has them. */
type SummaryResult = Partial<Pick<AssessmentAttemptResult, 'status' | 'startedAt' | 'completedAt' | 'attemptNumber' | 'attemptsTotal'>>
  & Pick<AssessmentAttemptResult, 'passed' | 'score' | 'maxScore' | 'percentage' | 'assessment' | 'answers'>;

function SummaryStats({ result, waiting, minutes }: { result: SummaryResult; waiting: number; minutes: number | null }) {
  const { t } = useTranslation();
  return <dl className="attempt-summary__stats">
      <div><dt>{t('assessments.statAuto')}</dt><dd>{t('assessments.scoreOutOf', { score: result.score, maxScore: result.maxScore })}</dd></div>
      <div><dt>{t('assessments.statWaiting')}</dt><dd>{t('assessments.questionsCount', { count: waiting })}</dd></div>
      {minutes !== null && <div><dt>{t('assessments.statTime')}</dt><dd>{t('assessments.minutesShort', { count: minutes })}</dd></div>}
      {result.attemptNumber && <div><dt>{t('assessments.statAttempt')}</dt><dd>{t('assessments.attemptOf', { number: result.attemptNumber, total: result.attemptsTotal ?? result.attemptNumber })}</dd></div>}
      <div><dt>{t('assessments.statPassing')}</dt><dd>{result.assessment.passingScore}%</dd></div>
    </dl>;
}

/** PR 630: the card with the result of an attempt; while a person still grades answers it says so and shows what is already counted. */
export function AttemptSummary({ result, children }: { result: SummaryResult; children?: ReactNode }) {
  const { t } = useTranslation();
  const waiting = result.status === 'pending_review' ? result.answers.filter(isManualAnswer).length : 0;
  const verdict: Verdict = result.status === 'pending_review' ? 'pending' : result.passed ? 'passed' : 'failed';
  const minutes = attemptMinutes(result.startedAt ?? null, result.completedAt ?? null);
  const label = t(`assessments.verdict.${verdict}`);
  return <section className={`attempt-summary attempt-summary--${verdict}`} aria-labelledby="attempt-summary-title">
    <span className="attempt-summary__tag" id="attempt-summary-title" role="status">{label}</span>
    <p className="attempt-summary__score">{verdict === 'pending'
      ? t('assessments.scoreOutOf', { score: result.score, maxScore: result.maxScore })
      : `${result.percentage}%`}</p>
    <p className="attempt-summary__lead">{verdict === 'pending'
      ? t('assessments.pendingLead', { score: result.score, maxScore: result.maxScore, count: waiting })
      : t('assessments.resultScore', { score: result.score, maxScore: result.maxScore, percentage: result.percentage })}</p>
    {verdict !== 'pending' && <div className="attempt-summary__message">{verdict === 'passed'
      ? (result.assessment.passMessage ? <RichText value={result.assessment.passMessage} /> : null)
      : (result.assessment.failMessage ? <RichText value={result.assessment.failMessage} /> : null)}</div>}
    <SummaryStats minutes={minutes} result={result} waiting={waiting} />
    {children && <div className="attempt-summary__actions">{children}</div>}
  </section>;
}

/** PR 630: every question with the answer of the employee and whether it is checked or still waits for a person. */
export function AnswerStatusList({ result }: { result: SummaryResult }) {
  const { t } = useTranslation();
  const waiting = result.answers.filter(isManualAnswer).length;
  return <section className="attempt-answers" aria-labelledby="attempt-answers-title">
    <h2 id="attempt-answers-title">{t('assessments.attemptsHistoryReview')}</h2>
    <p className="attempt-answers__hint">{waiting > 0 ? t('assessments.answersWaiting', { count: waiting }) : t('assessments.answersAllChecked')}</p>
    <ol className="attempt-answers__list">
      {result.answers.slice().sort((a, b) => a.question.order - b.question.order).map((answer) => {
        const manual = isManualAnswer(answer);
        const status = manual && result.status === 'pending_review' ? 'wait' : getAnswerOutcome(answer) === 'correct' ? 'ok' : 'bad';
        return <li key={answer.id} className={`attempt-answers__item attempt-answers__item--${status}`}>
          <div className="attempt-answers__head">
            <strong>{answer.question.title}</strong>
            <span className={`attempt-summary__tag attempt-summary__tag--${status}`}>{t(`assessments.answerStatus.${status}`)}</span>
          </div>
          <p className="attempt-answers__own"><span>{t('assessments.resultYourAnswer')}:</span> {ownAnswerText(answer, t)}</p>
        </li>;
      })}
    </ol>
  </section>;
}
