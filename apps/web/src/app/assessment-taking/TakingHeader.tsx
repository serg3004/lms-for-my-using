import { GameBar, type gameState } from '../../features/assessment-game/GameBar.js';
import { AssessmentMaterial } from '../../features/assessment-materials/AssessmentMaterial.js';
import type { AssessmentSummary } from '../../shared/apiClient.js';
import { countAnsweredQuestions, type QuestionWithOptions } from './model.js';
import { touchTarget } from './types.js';
import type { Taking } from './useTaking.js';

type Props = { q: Taking; assessment: AssessmentSummary; questions: QuestionWithOptions[] };

const eyebrow = { color: 'var(--color-primary)', fontWeight: 800, fontSize: '12px', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: '8px' } as const;

const formatTime = (seconds: number) => `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;

export function TakingHeader({ q, assessment, questions }: Props) {
  const { t, currentIndex } = q;
  return <section style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '20px', marginBottom: '18px', flexWrap: 'wrap' }}>
    <div>
      <div style={eyebrow}>{t('assessments.eyebrow')}</div>
      <h1 style={{ margin: 0, fontSize: 'clamp(24px,3vw,32px)', fontWeight: 800, color: 'var(--color-text)', lineHeight: 1.2 }}>
        {assessment.title}
      </h1>
      <p style={{ margin: '8px 0 0', color: 'var(--color-text-muted)', fontSize: '14px' }}>
        {assessment.mode === 'survey'
          ? t('assessments.survey.subtitleTaking', { current: currentIndex + 1, total: questions.length })
          : t('assessments.subtitleTaking', { current: currentIndex + 1, total: questions.length, score: assessment.passingScore })}
      </p>
      {assessment.presentation?.titleScreen === undefined && <AssessmentMaterial value={assessment.material} />}
    </div>
  </section>;
}

/** What the checker wrote when the attempt was returned for another try. */
export function ReturnedNotice({ q }: { q: Taking }) {
  const returned = q.loadState.status === 'loaded' ? q.loadState.data.startedAttempt?.returned : undefined;
  if (!returned?.length) return null;
  return <div role="status" className="rv-returned">
    <strong>{q.t('assessments.returnedTitle')}</strong>
    <p>{q.t('assessments.returnedBody')}</p>
    {returned.map((item) => <p key={item.questionId}>{item.comment}</p>)}
  </div>;
}

/** The strip that stays on top: how much is answered, the time and what went wrong with saving. */
export function TakingProgress({ q, questions, game }: Omit<Props, 'assessment'> & { game: ReturnType<typeof gameState> }) {
  const { t, secondsLeft, draft } = q;
  const answered = countAnsweredQuestions(questions, q.selected);
  const progress = questions.length ? Math.round(answered * 100 / questions.length) : 0;
  return <section style={{ position: 'sticky', top: 64, zIndex: 2, marginBottom: 16, padding: 10, borderRadius: 10, background: 'var(--color-surface)' }}>
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
      <span>{t('assessments.answeredCount', { count: answered, total: questions.length })}</span>
      {secondsLeft !== null && <span role="timer">{t('assessments.timerLabel')} {formatTime(secondsLeft)}</span>}
      <a href="#assessment-question-navigator" style={{ ...touchTarget, display: 'inline-flex', alignItems: 'center' }}>{t('assessments.questionNavTitle')}</a>
    </div>
    <GameBar game={game} />
    {q.watchNotices}
    {draft.failed && <div role="status">
      {t('assessments.saveInterrupted')}{' '}
      <button className="learner-btn learner-btn--secondary" style={touchTarget} type="button" onClick={draft.retry}>{t('assessments.retrySave')}</button>
    </div>}
    <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--color-text-muted)', fontSize: '13px', marginBottom: '8px' }}>
      <span>{t('assessments.progressLabel')}</span>
      <strong>{progress}%</strong>
    </div>
    <div style={{ height: '8px', background: 'var(--color-surface-muted)', borderRadius: '999px', overflow: 'hidden' }}>
      <div style={{ width: `${progress}%`, height: '100%', background: 'linear-gradient(90deg,#4f46e5,#7c3aed)', borderRadius: '999px' }} />
    </div>
  </section>;
}
