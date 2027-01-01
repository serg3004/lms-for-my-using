import { needsCheck, showsSubmit, type gameState } from '../../features/assessment-game/GameBar.js';
import { isQuestionAnswered, type QuestionWithOptions } from './model.js';
import { QuestionCard } from './QuestionCard.js';
import { touchTarget } from './types.js';
import type { Taking } from './useTaking.js';

type Props = { q: Taking; questions: QuestionWithOptions[]; game: ReturnType<typeof gameState>; locked: boolean; noBack: boolean | undefined; allQuestions: boolean };

const primary = 'learner-btn learner-btn--primary';

/** «Check the answer», «Submit» or «Next», whichever the moment calls for. */
function ForwardButton({ q, questions, game, locked, allQuestions }: Props) {
  const { t, currentIndex, sessionReady, secondsLeft } = q;
  const current = questions[currentIndex];
  const closed = !sessionReady || secondsLeft === 0;
  if (needsCheck(locked, game, q.recorded[current.id])) {
    return <button className={primary} style={touchTarget} type="button" disabled={q.checking || closed || !isQuestionAnswered(current, q.selected[current.id])}
      onClick={() => void q.checkAnswer(current)}>{t('assessments.policy.checkAnswer')}</button>;
  }
  if (showsSubmit(game, allQuestions, currentIndex, questions.length)) {
    return <button className={primary} style={touchTarget} disabled={q.submitState.status === 'submitting' || closed} type="submit">
      {q.submitState.status === 'submitting' ? t('assessments.submitting') : t('assessments.submitBtn')}
    </button>;
  }
  return <button className={primary} style={touchTarget} type="button" onClick={() => q.setCurrentIndex((i) => Math.min(questions.length - 1, i + 1))}>
    {t('assessments.nextQuestion')}
  </button>;
}

/** One question at a time, or all of them at once, with the buttons under them. */
export function TakingForm(props: Props) {
  const { q, questions, noBack, allQuestions } = props;
  const { t, currentIndex, submitState } = q;
  const shown = allQuestions ? questions.map((_, index) => index) : [currentIndex];
  return <form className="learner-quiz__form" style={{ minWidth: 0, overflowWrap: 'anywhere' }} onSubmit={q.submit}>
    <ol className="learner-quiz__questions" start={allQuestions ? 1 : currentIndex + 1}>
      {shown.map((index) => <QuestionCard key={questions[index].id} q={q} question={questions[index]} index={index} noBack={noBack} />)}
      <li className="learner-quiz__submit-row" style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', marginTop: '20px' }}>
        {!allQuestions && !noBack && <button className="learner-btn learner-btn--secondary" type="button" disabled={currentIndex === 0 || q.checking}
          onClick={() => q.setCurrentIndex((i) => Math.max(0, i - 1))}>
          {t('assessments.previousQuestion')}
        </button>}
        <ForwardButton {...props} />
      </li>
    </ol>
    {submitState.status === 'error' ? <p className="learner-quiz__submit-error" role="alert">{submitState.message}</p> : null}
  </form>;
}
