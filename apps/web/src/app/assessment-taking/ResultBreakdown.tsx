import { useTranslation } from 'react-i18next';

import { AssessmentMaterial } from '../../features/assessment-materials/AssessmentMaterial.js';
import { ownAnswerText, reviewedCorrectText } from '../../features/longread-exercises/answer-text.js';
import type { AttemptAnswerResult } from '../../shared/api/types.js';
import { RichText } from '../../shared/RichText.js';
import { AnswerPicture } from './AnswerPicture.js';
import { getAnswerOutcome } from './model.js';
import { TopicSummary } from './TopicSummary.js';

/** The answers of a handed-in test, right after it and on the review screen: by topic first, then question by question. */
export function ResultBreakdown({ answers }: { answers: AttemptAnswerResult[] }) {
  const { t } = useTranslation();
  if (!answers.length) return null;
  return <>
    <TopicSummary answers={answers} />
    <section className="learner-quiz__breakdown">
      <h2>{t('assessments.resultBreakdown')}</h2>
      <ol className="learner-quiz__breakdown-list">
        {answers
          .slice()
          .sort((a, b) => a.question.order - b.question.order)
          .map((answer) => {
            const outcome = getAnswerOutcome(answer);
            const outcomeIcon = { correct: '✓', partial: '½', incorrect: '✗' }[outcome];
            const outcomeLabel = { correct: t('assessments.resultCorrect'), partial: t('assessments.resultPartial'), incorrect: t('assessments.resultIncorrect') }[outcome];
            return (
              <li key={answer.id} className={`learner-quiz__breakdown-item learner-quiz__breakdown-item--${outcome}`}>
                <div className="learner-quiz__breakdown-icon">{outcomeIcon}</div>
                <div className="learner-quiz__breakdown-body">
                  <p className="learner-quiz__breakdown-question">{answer.question.title}</p>
                  <AssessmentMaterial value={answer.question.material} />
                  {(answer.question.options ?? []).map((option) => <AssessmentMaterial key={option.id} value={option.material} />)}
                  <p className="learner-quiz__breakdown-answer">
                    <span className="learner-quiz__breakdown-answer-label">{t('assessments.resultYourAnswer')}:</span>{' '}
                    {ownAnswerText(answer, t)}
                  </p>
                  <AnswerPicture answer={answer} />
                  {answer.reviewComment && <p style={{ whiteSpace: 'pre-wrap' }}>{answer.reviewComment}</p>}
                  {answer.feedback && <RichText value={answer.feedback} />}
                  {outcome !== 'correct' && (answer.correctDefinition || answer.correctOptions?.length) ? (
                    <p className="learner-quiz__breakdown-answer learner-quiz__breakdown-answer--correct">
                      <span className="learner-quiz__breakdown-answer-label">{t('assessments.resultCorrectAnswer')}:</span>{' '}
                      {reviewedCorrectText(answer, t)}
                    </p>
                  ) : null}
                  <p className="learner-quiz__breakdown-points">
                    {answer.score} / {answer.question.points} {outcomeLabel}
                  </p>
                </div>
              </li>
            );
          })}
      </ol>
    </section>
  </>;
}
