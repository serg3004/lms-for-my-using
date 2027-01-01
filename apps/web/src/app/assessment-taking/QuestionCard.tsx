import { AssessmentMaterial } from '../../features/assessment-materials/AssessmentMaterial.js';
import { correctAnswerText } from '../../features/longread-exercises/answer-text.js';
import { QuestionResponseFields } from '../../features/longread-exercises/QuestionResponseFields.js';
import type { RecordedAssessmentAnswer } from '../../shared/api/types.js';
import { RichText } from '../../shared/RichText.js';
import { isQuestionAnswered, type QuestionWithOptions } from './model.js';
import { QuestionOptions } from './QuestionOptions.js';
import { touchTarget } from './types.js';
import type { Taking } from './useTaking.js';

type Props = { q: Taking; question: QuestionWithOptions; index: number; noBack: boolean | undefined };

/** Right or wrong, the explanation and the correct answer, where the test shows them at once. */
function Verdict({ q, question, answer }: { q: Taking; question: QuestionWithOptions; answer: RecordedAssessmentAnswer }) {
  const { t } = q;
  return <div role="status">
    <p>{t(answer.isCorrect ? 'assessments.resultCorrect' : 'assessments.resultIncorrect')}</p>
    {answer.feedback && <RichText value={answer.feedback} />}
    {(answer.correctDefinition || answer.correctOptions?.length) && <p>
      {t('assessments.resultCorrectAnswer')} {correctAnswerText(question, {
        correctDefinition: answer.correctDefinition,
        correctOptionIds: answer.correctOptions?.map(({ id }) => id),
      }, t)}
    </p>}
  </div>;
}

function AnswerFields({ q, question }: { q: Taking; question: QuestionWithOptions }) {
  const value = q.selected[question.id];
  if (!question.definition) return <QuestionOptions q={q} question={question} />;
  return <QuestionResponseFields question={question}
    answer={typeof value === 'object' && !Array.isArray(value) ? { questionId: question.id, response: value } : null}
    onChange={({ response }) => { if (response) q.changeAnswer(question.id, response); }} />;
}

export function QuestionCard({ q, question, index, noBack }: Props) {
  const { t } = q;
  const checked = q.recorded[question.id];
  const answered = isQuestionAnswered(question, q.selected[question.id]);
  return <li id={`assessment-question-${question.id}`} style={{ scrollMarginTop: 160 }} className={`learner-quiz__question ${answered ? 'learner-quiz__question--answered' : ''}`}>
    <div className="learner-quiz__question-header">
      <span className="learner-quiz__question-num">{index + 1}</span>
      <h3 className="learner-quiz__question-title">{question.title}</h3>
      <span className="learner-quiz__question-points">{t('assessments.pointsCount', { count: question.points })}</span>
      {!noBack && <button className="learner-quiz__flag" style={touchTarget} type="button"
        aria-pressed={q.marked.includes(question.id)} onClick={() => q.toggleMarked(question.id)}>{t('assessments.markForReturn')}</button>}
    </div>
    {question.text ? <p className="learner-quiz__question-text"><RichText value={question.text} /></p> : null}
    <AssessmentMaterial value={question.material} />
    {question.imageUrl && <img src={question.imageUrl} alt={question.title} style={{ maxWidth: '100%', maxHeight: 360 }} />}
    <fieldset disabled={q.checking || !!checked || !q.sessionReady || q.secondsLeft === 0} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
      <AnswerFields q={q} question={question} />
    </fieldset>
    {checked?.isCorrect !== undefined && <Verdict q={q} question={question} answer={checked} />}
  </li>;
}
