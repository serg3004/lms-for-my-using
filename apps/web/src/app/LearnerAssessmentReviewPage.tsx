import { AnswerStatusList, AttemptSummary } from './assessment-taking/AttemptSummary.js';
import { AssessmentMaterial } from '../features/assessment-materials/AssessmentMaterial.js';
import { useTranslation } from 'react-i18next';
import { RichText, plainText } from '../shared/RichText.js';

import { AssessmentAttemptResult, getAttemptResult } from '../shared/apiClient.js';
import { AttemptFeedback } from '../features/assessment-feedback/AttemptFeedback.js';
import { PageState } from '../shared/ui.js';
import { useAsyncData } from '../shared/useAsyncData.js';
import { ownAnswerText, reviewedCorrectText } from '../features/longread-exercises/answer-text.js';

type AssessmentReviewData = { result: AssessmentAttemptResult };

export function LearnerAssessmentReviewPage({ attemptId }: { attemptId: string }) {
  const { t } = useTranslation();

  const { state: loadState } = useAsyncData<AssessmentReviewData>(
    async () => {
      const result = await getAttemptResult(attemptId);
      return { result };
    },
    [attemptId, t],
    {
      unauthenticated: t('assessments.sessionExpired'),
      notFound: t('assessments.reviewNotFound'),
      error: t('assessments.loadError'),
    },
  );

  const loginAction = <a href="/login">{t('login.navLink')}</a>;
  const assessmentsAction = <a href="/learn/assessments">{t('assessments.navLink')}</a>;

  if (loadState.status === 'loading') {
    return <PageState message={t('assessments.reviewLoading')} variant="loading" />;
  }

  if (loadState.status === 'unauthenticated') {
    return <PageState title={t('assessments.reviewTitle')} message={loadState.message} variant="error" action={loginAction} />;
  }

  if (loadState.status === 'notFound' || loadState.status === 'error') {
    return <PageState title={t('assessments.reviewTitle')} message={loadState.message} variant="error" action={assessmentsAction} />;
  }

  const { result } = loadState.data;
  const assessmentHref = result.longread?.lessonId ? `/learn/lessons/${encodeURIComponent(result.longread.lessonId)}` : result.longread?.longreadId ? `/learn/longreads/${encodeURIComponent(result.longread.longreadId)}` : result.longread ? '/learn/assessments' : `/learn/assessments/${encodeURIComponent(result.assessmentId)}`;

  return (
    <div className="learner-quiz">
      <nav className="learner-breadcrumb">
        <a href="/learn/assessments">{t('assessments.navLink')}</a>
        <span>›</span>
        <a href={assessmentHref}>{result.assessment.title}</a>
      </nav>

      {result.assessment.mode === 'survey' ? <>
        <div className="learner-quiz__result-banner learner-quiz__result-banner--passed" role="status">
          <span className="learner-quiz__result-label">{t('assessments.survey.thanks')}</span>
        </div>
        <section className="learner-quiz__breakdown">
          <h2>{t('assessments.survey.yourAnswers')}</h2>
          <ol className="learner-quiz__breakdown-list">
            {result.answers.slice().sort((a, b) => a.question.order - b.question.order).map((answer) =>
              <li key={answer.id} className="learner-quiz__breakdown-item">
                <div className="learner-quiz__breakdown-body">
                  <p className="learner-quiz__breakdown-question">{answer.question.title}</p>
                  <p className="learner-quiz__breakdown-answer">{ownAnswerText(answer, t)}</p>
                </div>
              </li>)}
          </ol>
        </section>
      </> : result.status === 'pending_review' ? <>
        <AttemptSummary result={result}>
          <a className="learner-btn learner-btn--secondary" href={assessmentHref}>{t('assessments.backToAssessment')}</a>
          <a className="learner-btn learner-btn--secondary" href="/learn/assessments">{t('assessments.toTestList')}</a>
        </AttemptSummary>
        <AnswerStatusList result={result} />
      </> : <>
      <div className={`learner-quiz__result-banner ${result.passed ? 'learner-quiz__result-banner--passed' : 'learner-quiz__result-banner--failed'}`}>
        <span className="learner-quiz__result-label">
          {result.passed
            ? (plainText(result.assessment.passMessage ?? '') ? <RichText value={result.assessment.passMessage ?? ''} /> : t('assessments.resultPassed'))
            : (plainText(result.assessment.failMessage ?? '') ? <RichText value={result.assessment.failMessage ?? ''} /> : t('assessments.resultFailed'))}
        </span>
        <span className="learner-quiz__result-score">
          {t('assessments.resultScore', { score: result.score, maxScore: result.maxScore, percentage: result.percentage })}
        </span>
        <span className="learner-quiz__result-passing">
          {t('assessments.resultPassingScore', { score: result.assessment.passingScore })}
        </span>
        {result.effectiveResult && <p>{t('assessments.policy.effective', {
          policy: t(`assessments.policy.${result.effectiveResult.policy}`), percentage: result.effectiveResult.percentage,
        })}</p>}
      </div>

      {result.answers.length > 0 ? (
        <section className="learner-quiz__breakdown">
          <h2>{t('assessments.resultBreakdown')}</h2>
          <ol className="learner-quiz__breakdown-list">
            {result.answers
              .slice()
              .sort((a, b) => a.question.order - b.question.order)
              .map((answer) => (
                <li key={answer.id} className={`learner-quiz__breakdown-item ${answer.isCorrect ? 'learner-quiz__breakdown-item--correct' : 'learner-quiz__breakdown-item--wrong'}`}>
                  <div className="learner-quiz__breakdown-icon">{answer.isCorrect ? '✓' : '✗'}</div>
                  <div className="learner-quiz__breakdown-body">
                    <p className="learner-quiz__breakdown-question">{answer.question.title}</p>
                    <AssessmentMaterial value={answer.question.material} />
                    {(answer.question.options ?? []).map((option) => <AssessmentMaterial key={option.id} value={option.material} />)}
                    <p className="learner-quiz__breakdown-answer">
                      <span className="learner-quiz__breakdown-answer-label">{t('assessments.resultYourAnswer')}:</span>{' '}
                      {ownAnswerText(answer, t)}
                    </p>
                    {answer.reviewComment && <p style={{ whiteSpace: 'pre-wrap' }}>{answer.reviewComment}</p>}
                    {answer.feedback && <RichText value={answer.feedback} />}
                    {!answer.isCorrect && (answer.correctDefinition || answer.correctOptions?.length) ? (
                      <p className="learner-quiz__breakdown-answer learner-quiz__breakdown-answer--correct">
                        <span className="learner-quiz__breakdown-answer-label">{t('assessments.resultCorrectAnswer')}:</span>{' '}
                        {reviewedCorrectText(answer, t)}
                      </p>
                    ) : null}
                    <p className="learner-quiz__breakdown-points">
                      {answer.score} / {answer.question.points} {t(answer.isCorrect ? 'assessments.resultCorrect' : answer.score > 0 ? 'assessments.resultPartial' : 'assessments.resultIncorrect')}
                    </p>
                  </div>
                </li>
              ))}
          </ol>
        </section>
      ) : null}

      </>}
      {/* PR 544: the form about the test stays available from the attempt until it is sent. */}
      {result.assessment.mode !== 'survey' && result.status !== 'in_progress' && <AttemptFeedback attemptId={result.id} />}
      {result.longread && <p>{t('longreadExercises.resultVersion', { version: result.longread.version })}</p>}
      <div className="learner-quiz__result-actions">
        <a className="learner-btn learner-btn--primary" href={assessmentHref}>{t('assessments.backToAssessment')}</a>
      </div>
    </div>
  );
}
