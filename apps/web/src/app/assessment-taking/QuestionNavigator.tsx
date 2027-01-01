import { isQuestionAnswered, type QuestionWithOptions } from './model.js';
import type { Taking } from './useTaking.js';

type Props = { q: Taking; questions: QuestionWithOptions[]; locked: boolean; noBack: boolean | undefined };

const swatch = { width: '12px', height: '12px', borderRadius: '4px', flexShrink: 0, display: 'inline-block' } as const;
const legend = [
  ['assessments.legendAnswered', { background: 'var(--color-success-bg)', border: '1px solid #b7ead6' }],
  ['assessments.legendCurrent', { background: 'var(--color-primary)', border: '1px solid var(--color-primary)' }],
  ['assessments.legendNoAnswer', { background: 'var(--color-surface)', border: '1px solid var(--color-border)' }],
] as const;

function navStyle(isCurrent: boolean, isDone: boolean) {
  const look = isCurrent
    ? { border: '1px solid var(--color-primary)', background: 'var(--assessment-accent, var(--color-primary))', color: 'var(--assessment-on-accent, var(--color-on-primary))' }
    : isDone ? { border: '1px solid #b7ead6', background: 'var(--color-success-bg)', color: 'var(--color-success)' }
      : { border: '1px solid var(--color-border)', background: 'var(--color-surface)', color: 'var(--color-text)' };
  return { ...look, borderRadius: '10px', minHeight: '44px', fontWeight: 700, fontSize: '14px', cursor: 'pointer' } as const;
}

function NavButton({ q, questions, locked, noBack, index: i }: Props & { index: number }) {
  const { t, currentIndex } = q;
  const question = questions[i];
  const isDone = isQuestionAnswered(question, q.selected[question.id]);
  const isCurrent = i === currentIndex;
  const marked = q.marked.includes(question.id);
  const blockedAhead = locked && i > currentIndex && (i !== currentIndex + 1 || !q.recorded[questions[currentIndex].id]);
  return <button
    type="button"
    aria-current={isCurrent ? 'step' : undefined}
    aria-label={t('assessments.questionNavItem', { number: i + 1, status: t(isDone ? 'assessments.legendAnswered' : 'assessments.legendNoAnswer') }) + (marked ? ` · ${t('assessments.markForReturn')}` : '')}
    disabled={q.checking || (noBack && i !== currentIndex) || blockedAhead}
    onClick={() => {
      q.setCurrentIndex(i);
      requestAnimationFrame(() => document.getElementById(`assessment-question-${question.id}`)?.scrollIntoView({ block: 'start' }));
    }}
    style={navStyle(isCurrent, isDone)}
  >
    {i + 1}{marked ? ' ⚑' : ''}
  </button>;
}

/** The numbers of all questions beside the test. */
export function QuestionNavigator(props: Props) {
  const { t } = props.q;
  return <aside style={{ position: 'sticky', top: 160, maxHeight: 'calc(100dvh - 160px)', overflow: 'auto', scrollMarginTop: 160 }} id="assessment-question-navigator" aria-labelledby="assessment-question-navigator-title">
    <div style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: '20px', boxShadow: '0 8px 24px rgba(23,32,51,.05)', padding: '24px' }}>
      <h3 id="assessment-question-navigator-title" style={{ margin: '0 0 16px', fontSize: '18px', color: 'var(--color-text)' }}>{t('assessments.questionNavTitle')}</h3>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(44px, 1fr))', gap: '8px' }}>
        {props.questions.map((question, index) => <NavButton key={question.id} {...props} index={index} />)}
      </div>
      <div style={{ display: 'grid', gap: '10px', marginTop: '18px', color: 'var(--color-text-muted)', fontSize: '13px' }}>
        {legend.map(([key, colors]) => <div key={key} style={{ display: 'flex', alignItems: 'center', gap: '9px' }}>
          <span style={{ ...swatch, ...colors }} />
          {t(key)}
        </div>)}
      </div>
    </div>
  </aside>;
}
