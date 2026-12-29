import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { LongreadScenario } from '@lms/shared/longread-visual';

import { Picture } from '../longread-visual/Picture.js';
import './scenario.css';

type Choice = LongreadScenario['steps'][number]['choices'][number];
const start = { at: 0, picked: null as string | null, good: 0, judged: 0 };

/** A choice scenario: the situation, the reader's answer and what it leads to. Kept only on the reader's screen. */
export function ScenarioView({ content }: { content: LongreadScenario }) {
  const { t } = useTranslation();
  const [state, setState] = useState(start);
  const outcome = useRef<HTMLDivElement>(null);
  const moved = useRef(false);
  const step = content.steps[state.at] ?? content.steps[0]!;
  const picked = step.choices.find((choice) => choice.id === state.picked);
  const next = picked?.next ? content.steps.findIndex((item) => item.id === picked.next) : -1;
  const ended = step.choices.length === 0 || Boolean(picked && next < 0);
  useEffect(() => { if (moved.current) outcome.current?.focus(); moved.current = false; }, [state]);

  function go(patch: Partial<typeof start>) { moved.current = true; setState((value) => ({ ...value, ...patch })); }
  function pick(choice: Choice) {
    go({ picked: choice.id, good: state.good + (choice.outcome === 'good' ? 1 : 0), judged: state.judged + (choice.outcome === 'neutral' ? 0 : 1) });
  }

  return <div className="lsc">
    {content.title && <p><strong>{content.title}</strong></p>}
    <div className="lsc-screen">
      {step.fileId && <Picture fileId={step.fileId} alt={step.decorative ? '' : step.alt} className="lsc-picture" />}
      <div className="lv-bubble" ref={picked ? undefined : outcome} tabIndex={-1}>{step.speaker && <strong>{step.speaker}</strong>}<span>{step.text}</span></div>
      {!picked && step.choices.length > 0 && <div className="lsc-choices" role="group" aria-label={t('longreadScenario.answer')}>
        {step.choices.map((choice) => <button key={choice.id} type="button" className="admin-btn admin-btn--secondary" data-lr-event="step" onClick={() => pick(choice)}>{choice.label}</button>)}
      </div>}
      {picked && <>
        <p className="lv-bubble lsc-mine"><strong>{t('longreadScenario.you')}</strong><span>{picked.label}</span></p>
        <div className={`lsc-result lsc-result--${picked.outcome}`} ref={outcome} tabIndex={-1} role="status">
          {picked.outcome !== 'neutral' && <strong>{t(`longreadScenario.outcomes.${picked.outcome}`)}</strong>}
          {picked.feedback && <span>{picked.feedback}</span>}
        </div>
      </>}
      {ended && <p><strong>{t('longreadScenario.end')}</strong>{state.judged > 0 && ` ${t('longreadScenario.score', { good: state.good, total: state.judged })}`}</p>}
      <div className="lv-acts">
        {picked && next >= 0 && <button type="button" className="admin-btn admin-btn--primary" data-lr-event="step" onClick={() => go({ at: next, picked: null })}>{t('longreadScenario.next')}</button>}
        {(state.at > 0 || picked) && <button type="button" className="admin-btn admin-btn--secondary" onClick={() => go(start)}>{t('longreadScenario.again')}</button>}
      </div>
    </div>
    {/* On paper there is nothing to press, so every situation is printed with its answers. */}
    <ol className="lsc-print">{content.steps.map((item) => <li key={item.id}>
      {item.speaker && <strong>{item.speaker}: </strong>}{item.text}
      {item.choices.length > 0 && <ul>{item.choices.map((choice) => <li key={choice.id}>{choice.label}{choice.feedback && ` — ${choice.feedback}`}</li>)}</ul>}
    </li>)}</ol>
  </div>;
}
