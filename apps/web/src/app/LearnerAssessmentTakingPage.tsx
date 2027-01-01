import { PageState } from '../shared/ui.js';
import { TakingScreen } from './assessment-taking/TakingScreen.js';
import type { TakingProps } from './assessment-taking/types.js';
import { useTaking, type Taking } from './assessment-taking/useTaking.js';

/** The test did not load. */
function LoadProblem({ q }: { q: Taking }) {
  const { t, loadState } = q;
  if (loadState.status === 'loading') return <PageState message={t('assessments.takeLoading')} variant="loading" />;
  if (loadState.status === 'loaded') return null;
  const action = loadState.status === 'unauthenticated'
    ? <a href="/login">{t('login.navLink')}</a>
    : <a href="/learn/assessments">{t('assessments.navLink')}</a>;
  return <PageState title={t('assessments.takeTitle')} message={loadState.message} variant="error" action={action} />;
}

export function LearnerAssessmentTakingPage(props: TakingProps) {
  const q = useTaking(props);
  const { t, loadState, timerError } = q;
  if (loadState.status !== 'loaded') return <LoadProblem q={q} />;
  if (timerError) {
    return <PageState title={t('assessments.takeTitle')} message={timerError} variant="error"
      action={<button type="button" className="learner-btn learner-btn--secondary" onClick={() => {
        q.setTimerError(null);
        if (q.secondsLeft === 0) q.setExpiryRetry((value) => value + 1);
        else q.setStartRetry((value) => value + 1);
      }}>{t('assessments.retrySave')}</button>} />;
  }
  return <TakingScreen q={q} assessment={loadState.data.assessment} questions={loadState.data.questions} />;
}
