import { useEffect, useRef, useState, type RefObject } from 'react';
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
      <Scene step={step} />
      <div className="lv-bubble" ref={picked ? undefined : outcome} tabIndex={-1}>{step.speaker && <strong>{step.speaker}</strong>}<span>{step.text}</span></div>
      {picked ? <Outcome picked={picked} focus={outcome} /> : <Answers choices={step.choices} onPick={pick} />}
      {ended && <Ending good={state.good} judged={state.judged} />}
      <div className="lv-acts">
        {picked && next >= 0 && <button type="button" className="admin-btn admin-btn--primary" data-lr-event="step" onClick={() => go({ at: next, picked: null })}>{t('longreadScenario.next')}</button>}
        {(state.at > 0 || picked) && <button type="button" className="admin-btn admin-btn--secondary" onClick={() => go(start)}>{t('longreadScenario.again')}</button>}
      </div>
    </div>
    <Printed steps={content.steps} />
  </div>;
}

function Scene({ step }: { step: LongreadScenario['steps'][number] }) {
  return step.fileId ? <Picture fileId={step.fileId} alt={step.decorative ? '' : step.alt} className="lsc-picture" /> : null;
}

function Ending({ good, judged }: { good: number; judged: number }) {
  const { t } = useTranslation();
  return <p><strong>{t('longreadScenario.end')}</strong>{judged > 0 && ` ${t('longreadScenario.score', { good, total: judged })}`}</p>;
}

function Answers({ choices, onPick }: { choices: Choice[]; onPick: (choice: Choice) => void }) {
  const { t } = useTranslation();
  if (!choices.length) return null;
  return <div className="lsc-choices" role="group" aria-label={t('longreadScenario.answer')}>
    {choices.map((choice) => <button key={choice.id} type="button" className="admin-btn admin-btn--secondary" data-lr-event="step" onClick={() => onPick(choice)}>{choice.label}</button>)}
  </div>;
}

function Outcome({ picked, focus }: { picked: Choice; focus: RefObject<HTMLDivElement | null> }) {
  const { t } = useTranslation();
  return <>
    <p className="lv-bubble lsc-mine"><strong>{t('longreadScenario.you')}</strong><span>{picked.label}</span></p>
    <div className={`lsc-result lsc-result--${picked.outcome}`} ref={focus} tabIndex={-1} role="status">
      {picked.outcome !== 'neutral' && <strong>{t(`longreadScenario.outcomes.${picked.outcome}`)}</strong>}
      {picked.feedback && <span>{picked.feedback}</span>}
    </div>
  </>;
}

/** On paper there is nothing to press, so every situation is printed with its answers. */
function Printed({ steps }: { steps: LongreadScenario['steps'] }) {
  return <ol className="lsc-print">{steps.map((item) => <li key={item.id}>
    {item.speaker && <strong>{item.speaker}: </strong>}{item.text}
    {item.choices.length > 0 && <ul>{item.choices.map((choice) => <li key={choice.id}>{choice.label}{choice.feedback && ` — ${choice.feedback}`}</li>)}</ul>}
  </li>)}</ol>;
}
