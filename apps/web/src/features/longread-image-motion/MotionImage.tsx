import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useTranslation } from 'react-i18next';
import type { LongreadImageMotion } from '@lms/shared/longread-visual';
import { clipPathOf, originOf, PART_KINDS, PART_STAGGER_MS, PRESET_KINDS, STEP_MS, stepTransform, timingOf } from './motion.js';
import { reportReaderInteraction } from '../longread-reader/readerInteractionEvent.js';
import './motion-image.css';
import { useWanted } from '../longread-motion/paused.js';

const reducedQuery = '(prefers-reduced-motion: reduce)';
/** The system asks for less motion, or the connection saves data: nothing starts by itself and the end state is shown. */
function discouraged(): boolean {
  try { return window.matchMedia(reducedQuery).matches || (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true; } catch { return false; }
}

type Props = { url: string; alt: string; motion: LongreadImageMotion; compact?: boolean; onError?: () => void; draw?: React.ReactNode };

/**
 * PR 591: a picture with the movement made in the «Animate» window. Everything is computed on the device (Web Animations and CSS transitions, no video and no
 * server work). It starts when it comes into view, can always be paused, and shows the end state without movement under «reduce motion» and the author's chosen frame in print.
 * `compact` is a live thumbnail: no button, nothing else on top.
 */
export default function MotionImage({ url, alt, motion, compact = false, onError, draw }: Props) {
  const { t } = useTranslation();
  const root = useRef<HTMLDivElement>(null), world = useRef<HTMLDivElement>(null), partNodes = useRef<(HTMLImageElement | null)[]>([]);
  const animations = useRef<Animation[]>([]);
  const [visible, setVisible] = useState(compact), [choice, setChoice] = useState<boolean | null>(null), [printing, setPrinting] = useState(false), [step, setStep] = useState(0);
  const [lowMotion] = useState(discouraged);
  const steps = motion.steps.length, inSteps = motion.mode === 'steps';
  const still = choice === null && lowMotion;
  const playing = useWanted(choice, setChoice, visible && !lowMotion);
  const key = JSON.stringify(motion);

  useEffect(() => {
    const node = root.current;
    if (compact || !node || typeof IntersectionObserver === 'undefined') { setVisible(true); return; }
    const observer = new IntersectionObserver(([entry]) => setVisible(Boolean(entry?.isIntersecting)), { threshold: 0.25 });
    observer.observe(node); return () => observer.disconnect();
  }, [compact]);
  useEffect(() => {
    const before = () => flushSync(() => setPrinting(true)), after = () => setPrinting(false);
    window.addEventListener('beforeprint', before); window.addEventListener('afterprint', after);
    return () => { window.removeEventListener('beforeprint', before); window.removeEventListener('afterprint', after); };
  }, []);

  // Presets and parts: Web Animations on the picture or on its masked copies. They are created paused and started by `playing`.
  useEffect(() => {
    const created: Animation[] = [];
    animations.current = created;
    const endState = still || printing;
    const end = printing ? motion.printFrame === 'end' : true;
    const add = (node: HTMLElement | null, kind: (typeof PRESET_KINDS)[keyof typeof PRESET_KINDS], delay: number) => {
      if (!node || typeof node.animate !== 'function') return;
      const animation = node.animate(kind.frames, timingOf(kind, motion, delay));
      animation.pause();
      if (endState) { if (end && kind.progressive) { animation.effect?.updateTiming({ iterations: 1, direction: 'normal', delay: 0 }); animation.finish(); } else animation.cancel(); }
      created.push(animation);
    };
    if (motion.mode === 'preset') add(world.current, PRESET_KINDS[motion.preset], 0);
    if (motion.mode === 'parts') motion.parts.forEach((part, index) => add(partNodes.current[index] ?? null, PART_KINDS[part.motion], index * PART_STAGGER_MS + part.delay * 1000));
    return () => { created.forEach((animation) => animation.cancel()); };
    // `key` carries every setting of the movement.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, url, still, printing]);
  useEffect(() => {
    if (still || printing) return;
    for (const animation of animations.current) { if (playing) animation.play(); else animation.pause(); }
    if (playing && !compact && animations.current.length) reportReaderInteraction(root.current, 'animation');
  }, [playing, key, url, still, printing, compact]);

  // Steps: a timer moves from one step to the next; the picture settles by a CSS transition.
  const interval = STEP_MS[motion.speed];
  useEffect(() => {
    if (!inSteps || !playing || still || printing || !steps) return;
    if (!compact) reportReaderInteraction(root.current, 'animation');
    const timer = setInterval(() => setStep((current) => (current >= steps ? (motion.repeat === 'loop' ? 0 : current) : current + 1)), interval);
    return () => clearInterval(timer);
  }, [inSteps, playing, still, printing, steps, interval, motion.repeat, compact]);
  const previousStep = useRef(step);
  useEffect(() => {
    if (step !== previousStep.current && step > 0 && !compact && playing) reportReaderInteraction(root.current, 'step');
    previousStep.current = step;
  }, [compact, playing, step]);
  const shown = printing ? (motion.printFrame === 'end' ? steps : 0) : still ? steps : Math.min(step, steps);
  const transform = inSteps ? stepTransform(shown ? motion.steps[shown - 1] : undefined) : null;

  const toggle = () => {
    if (inSteps && !playing && step >= steps && motion.repeat === 'once') setStep(0);
    setChoice(!playing);
  };
  const label = !playing ? t('longreadImageMotion.play') : t('longreadImageMotion.pause');
  return <div ref={root} className="mi" data-still={still || printing ? '' : undefined} style={{ ['--mi-ms' as string]: `${Math.round(interval * 0.6)}ms` }}>
    <div className="mi-inner">
      <div ref={world} className="mi-world" style={transform ? { transform: transform.transform, opacity: transform.opacity } : undefined}>
        <img className="mi-base" src={url} alt={alt} decoding="async" onError={onError} />
        {motion.mode === 'parts' && motion.parts.map((part, index) => <img key={part.id} ref={(node) => { partNodes.current[index] = node; }} className="mi-part" src={url} alt="" aria-hidden="true" decoding="async"
          style={{ clipPath: clipPathOf(part), transformOrigin: originOf(part) }} />)}
        {inSteps && motion.callouts.map((callout, index) => <Callout key={callout.id} callout={callout} order={index + 1} shown={callout.step <= shown} />)}
      </div>
      {draw}
    </div>
    {!compact && (!inSteps || steps > 0) ? <button type="button" className="mi-btn lr-no-print" aria-pressed={playing} aria-label={label} title={label} onClick={toggle}>
      <span aria-hidden="true">{playing ? '❚❚' : '▶'}</span>
    </button> : null}
  </div>;
}

function Callout({ callout, order, shown }: { callout: LongreadImageMotion['callouts'][number]; order: number; shown: boolean }) {
  const position = { left: `${callout.x}%`, top: `${callout.y}%`, width: `${callout.w}%`, height: `${callout.h}%` };
  const text = callout.text;
  const common = { className: `mi-callout mi-callout--${callout.kind}`, 'data-shown': shown ? '' : undefined };
  if (callout.kind === 'marker') return <span {...common} style={{ left: position.left, top: position.top }}><span>{text || order}</span></span>;
  if (callout.kind === 'arrow') return <span {...common} style={position}>
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M2 50H92M70 22L96 50L70 78" fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" /></svg>
    {text && <small>{text}</small>}</span>;
  return <span {...common} style={position}>{text && <small>{text}</small>}</span>;
}
