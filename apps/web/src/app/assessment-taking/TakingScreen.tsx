import type { CSSProperties } from 'react';
import { Navigate } from 'react-router-dom';
import { requiresLockedAnswers } from '@lms/shared/assessment-policy';
import { gameState } from '../../features/assessment-game/GameBar.js';
import type { AssessmentSummary } from '../../shared/apiClient.js';
import { RichText } from '../../shared/RichText.js';
import { PageState } from '../../shared/ui.js';
import { supportsTakingQuestion, type QuestionWithOptions } from './model.js';
import { QuestionNavigator } from './QuestionNavigator.js';
import { TakingDone } from './TakingDone.js';
import { TakingForm } from './TakingForm.js';
import { ReturnedNotice, TakingHeader, TakingProgress } from './TakingHeader.js';
import { TakingStartScreen } from './TakingStartScreen.js';
import { takingTheme } from './takingTheme.js';
import type { Taking } from './useTaking.js';

type Loaded = { q: Taking; assessment: AssessmentSummary; questions: QuestionWithOptions[]; backLink: string; style: CSSProperties | undefined };

/** What the author chose to show instead of the results, when it is not the results themselves. */
function finishedScreen({ q, assessment, backLink, style }: Loaded) {
  const { t, preview, submitState } = q;
  const presentation = submitState.status === 'done' ? submitState.result.assessment.presentation : assessment.presentation;
  const mode = presentation?.finalScreen ?? 'results';
  if (mode === 'none') return preview ? <></> : <Navigate to={backLink} replace />;
  if (mode === 'message') {
    const message = presentation?.completionMessage;
    return <div className="learner-quiz" style={style}>
      <h1>{t('assessments.presentation.completed')}</h1>
      {message && <RichText value={message} />}
      {!preview && <a className="learner-btn learner-btn--primary" href={backLink}>{t('assessments.backToAssessment')}</a>}
    </div>;
  }
  return null;
}

function Questions({ q, assessment, questions, backLink, style }: Loaded) {
  const { t, preview } = q;
  const locked = requiresLockedAnswers(assessment.policy);
  const noBack = assessment.policy?.preventBacktracking;
  const allQuestions = assessment.policy?.oneQuestion === false && !locked;
  const game = gameState(assessment.policy, questions, q.recorded);
  return <div className="learner-quiz" style={style}>
    {!preview && <nav className="learner-breadcrumb">
      <a href="/learn/assessments">{t('assessments.navLink')}</a>
      <span>›</span>
      <a href={backLink}>{assessment.title}</a>
    </nav>}
    <TakingHeader q={q} assessment={assessment} questions={questions} />
    <ReturnedNotice q={q} />
    <TakingProgress q={q} questions={questions} game={game} />
    {questions.length === 0 ? (
      <p className="learner-quiz__empty">{t('assessments.noQuestions')}</p>
    ) : (
      <div className="edit-layout">
        <TakingForm q={q} questions={questions} game={game} locked={locked} noBack={noBack} allQuestions={allQuestions} />
        <QuestionNavigator q={q} questions={questions} locked={locked} noBack={noBack} />
      </div>
    )}
  </div>;
}

/** The loaded test: title screen, questions or what comes after them. */
export function TakingScreen({ q, assessment, questions }: { q: Taking; assessment: AssessmentSummary; questions: QuestionWithOptions[] }) {
  const { t, submitState, expired } = q;
  const backLink = `/learn/assessments/${encodeURIComponent(q.assessmentId)}`;
  const style = takingTheme(assessment.presentation);
  const props = { q, assessment, questions, backLink, style };
  if (assessment.presentation?.titleScreen && !q.titleAccepted && !q.preview?.startIndex) {
    return <TakingStartScreen q={q} assessment={assessment} count={questions.length} style={style} />;
  }
  const finished = expired || submitState.status === 'done' ? finishedScreen(props) : null;
  if (finished) return finished;
  if (expired) {
    return <PageState title={t('assessments.timerExpired')} message={t('assessments.timeEnded')}
      action={<a href={`/learn/attempts/${q.attemptId}`}>{t('assessments.attemptsHistoryReview')}</a>} />;
  }
  if (questions.some((question) => !supportsTakingQuestion(question))) {
    return <PageState title={assessment.title} message={t('assessments.typedQuestionUnavailable')} variant="error" action={<a href="/learn/assessments">{t('assessments.navLink')}</a>} />;
  }
  if (submitState.status === 'done') return <TakingDone q={q} done={submitState} assessment={assessment} backLink={backLink} style={style} />;
  return <Questions {...props} />;
}
