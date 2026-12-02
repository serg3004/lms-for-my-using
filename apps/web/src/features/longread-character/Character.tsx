import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CHARACTER_ACTIONS, CHARACTER_HEROES, characterContentSchema, type LongreadCharacter } from '@lms/shared/longread-visual';
import { reportReaderInteraction } from '../longread-reader/readerInteractionEvent.js';
import './character.css';

export function Character({ value, preview = false, still = false }: { value: LongreadCharacter; preview?: boolean; still?: boolean }) {
  const { t } = useTranslation();
  const figure = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(false);
  const [choice, setChoice] = useState<boolean | null>(null);
  useEffect(() => {
    if (still) return;
    if (!figure.current || typeof IntersectionObserver === 'undefined') { setVisible(true); return; }
    const observer = new IntersectionObserver(([entry]) => setVisible(Boolean(entry?.isIntersecting)));
    observer.observe(figure.current);
    return () => observer.disconnect();
  }, [still]);
  const [ended, setEnded] = useState(false);
  const playing = !still && !ended && visible && (choice ?? (preview || value.trigger === 'visible'));
  const faceOnly = value.hero === 'smiley';
  const happy = ['smile', 'celebrate', 'thumbsUp', 'wink'].includes(value.action);
  const duration = value.action === 'run' ? 0.35 : value.action === 'walk' ? 1.15 : 0.8;
  const motion = (name: string, direction = 'normal', origin = 'center') => playing ? {
    animation: `lrc-${name} ${duration}s ease-in-out ${preview || value.loop === 'loop' ? 'infinite' : '1'} ${direction}`,
    transformBox: 'fill-box' as const,
    transformOrigin: origin,
  } : undefined;
  const stride = value.action === 'run' || value.action === 'walk';
  const bodyAction = stride || value.action === 'celebrate' ? 'jump' : value.action === 'think' || value.action === 'smile' ? 'sway' : value.action;
  const wave = ['wave', 'thumbsUp', 'celebrate'].includes(value.action);
  return <figure ref={figure} className="lr-character" style={{ width: `${value.width}%`, marginInline: 'auto' }}
    data-playing={playing} data-action={value.action} onAnimationEnd={() => { if (!preview && value.loop === 'once') setEnded(true); }}>
    <svg viewBox="0 0 120 120" role="img" aria-label={value.alt} style={{ display: 'block', width: '100%' }}>
      <g transform={value.direction === 'left' ? 'translate(120 0) scale(-1 1)' : undefined}>
        <g className="lrc-body" style={motion(bodyAction)}>
          {!faceOnly && <g fill="none" stroke="var(--color-primary)" strokeWidth="8" strokeLinecap="round">
            <path style={stride ? motion('stride', 'alternate', 'center top') : undefined} d="M54 78l-6 15-12 7" />
            <path style={stride ? motion('stride', 'alternate-reverse', 'center top') : undefined} d="M64 78l6 15 12 7" />
            <path style={value.action === 'run' ? motion('stride', 'alternate', 'center top') : undefined} d={value.action === 'think' ? 'M50 57l-10 12 13-23' : 'M50 57l-16 13'} />
            <path style={wave || value.action === 'run' ? motion('stride', 'alternate-reverse', wave ? 'left center' : 'center top') : undefined} d={wave ? 'M70 57l15 3 6-16' : 'M70 57l16 13'} />
            {value.action === 'thumbsUp' && <path d="M91 44l-2-8" strokeWidth="5" />}
            <rect x="48" y="49" width="24" height="31" rx="7" fill="var(--color-primary)" stroke="none" />
          </g>}
          <g transform={faceOnly ? 'translate(-48 -4) scale(1.8)' : undefined}>
            {value.hero === 'robot' ? <rect x="41" y="18" width="38" height="35" rx="8" fill="#a4b7c9" /> :
              <circle cx="60" cy="35" r="18" fill={faceOnly ? '#ffd467' : '#f2ba95'} />}
            {value.hero === 'worker' && <path d="M40 33h41v-4h-4a17 17 0 0 0-34 0h-3z" fill="var(--color-primary)" />}
            <g fill="#273040">
              <circle cx="54" cy="36" r="2" />
              <circle style={value.action === 'wink' ? motion('wink') : undefined} cx="66" cy="36" r="2" />
              {value.action === 'surprise' ? <circle cx="60" cy="44" r="4" /> :
                <path d={happy ? 'M54 42q6 10 12 0' : value.action === 'cry' ? 'M55 46q5-7 10 0' : 'M56 44h8'} stroke="#273040" strokeWidth="2" fill="none" strokeLinecap="round" />}
            </g>
            {value.action === 'cry' && <path className="lrc-tears" style={motion('tears')} d="M52 40q-6 9 0 9t0-9m16 0q-6 9 0 9t0-9" fill="#267fc1" />}
          </g>
        </g>
      </g>
    </svg>
    {!preview && <button type="button" className="admin-btn admin-btn--secondary lr-no-print" style={{ minHeight: 44, maxWidth: '100%' }}
      onClick={() => { setEnded(false); setChoice(!playing); if (!playing) reportReaderInteraction(figure.current, 'animation'); }}>
      {t(playing ? 'longreadAnimation.pause' : 'longreadAnimation.play')}
    </button>}
  </figure>;
}

export function CharacterEditor({ content, onChange }: { content: Record<string, unknown>; onChange: (value: Record<string, unknown>) => void }) {
  const { t } = useTranslation();
  const rawAlt = typeof content.alt === 'string' ? content.alt : '';
  const value = characterContentSchema.parse({ ...content, alt: rawAlt.trim() || t('longreadVisual.new.hero') });
  const set = (patch: Partial<LongreadCharacter>) => onChange({ ...value, alt: rawAlt, ...patch });
  return <div>
    <fieldset className="lrc-choices">
      <legend>{t('longreadCharacter.heroLabel')}</legend>
      {CHARACTER_HEROES.map((hero) => <button key={hero} type="button" className="admin-btn" aria-pressed={hero === value.hero}
        onClick={() => set({ hero, alt: rawAlt === t('longreadVisual.new.hero') || rawAlt === t(`longreadCharacter.${value.hero}`) ? t(`longreadCharacter.${hero}`) : rawAlt })}>{t(`longreadCharacter.${hero}`)}</button>)}
    </fieldset>
    <fieldset className="lrc-choices">
      <legend>{t('longreadCharacter.actionLabel')}</legend>
      {CHARACTER_ACTIONS.map((action) => <button key={action} type="button" className="admin-btn" aria-pressed={action === value.action}
        onClick={() => set({ action })}>{t(`longreadCharacter.${action}`)}</button>)}
    </fieldset>
    <Character key={`${value.hero}:${value.action}`} value={value} preview />
    <label>{t('longreadCharacter.direction')} <select value={value.direction} onChange={(event) => set({ direction: event.target.value as LongreadCharacter['direction'] })}>
      <option value="left">{t('longreadCharacter.left')}</option><option value="right">{t('longreadCharacter.right')}</option>
    </select></label>
    <label>{t('longreadFiles.width')} <input type="number" min={10} max={100} value={value.width}
      onChange={(event) => set({ width: Math.max(10, Math.min(100, Math.round(event.target.valueAsNumber || 10))) })} /></label>
    <label>{t('longreadCharacter.repeat')} <select value={value.loop} onChange={(event) => set({ loop: event.target.value as LongreadCharacter['loop'] })}>
      <option value="loop">{t('longreadCharacter.loop')}</option><option value="once">{t('longreadCharacter.once')}</option>
    </select></label>
    <label>{t('longreadCharacter.trigger')} <select value={value.trigger} onChange={(event) => set({ trigger: event.target.value as LongreadCharacter['trigger'] })}>
      <option value="visible">{t('longreadCharacter.visible')}</option><option value="click">{t('longreadCharacter.click')}</option>
    </select></label>
    <label>{t('longreadFiles.alt')} <input required maxLength={2000} value={rawAlt} onChange={(event) => set({ alt: event.target.value })} /></label>
  </div>;
}
