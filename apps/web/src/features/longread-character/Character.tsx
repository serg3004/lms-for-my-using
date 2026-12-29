import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CHARACTER_ACTIONS, CHARACTER_HEROES, characterContentSchema, type LongreadCharacter } from '@lms/shared/longread-visual';
import { reportReaderInteraction } from '../longread-reader/readerInteractionEvent.js';
import { useWanted } from '../longread-motion/paused.js';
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
  const [ended, setEnded] = useState(false), wanted = useWanted(choice, setChoice, preview || value.trigger === 'visible');
  const playing = !still && !ended && visible && wanted;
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
  const wave = ['wave', 'thumbsUp', 'celebrate'].includes(value.action), think = value.action === 'think', sad = value.action === 'cry';
  const robot = value.hero === 'robot', skin = '#f2ba95', hand = robot ? '#cbd5e1' : skin;
  const shirt = robot ? '#94a3b8' : value.hero === 'worker' ? '#f97316' : 'var(--color-primary)', sleeve = robot ? '#64748b' : shirt;
  const pants = robot ? '#64748b' : '#334155', shoes = robot ? '#334155' : '#1f2937';
  return <figure ref={figure} className="lr-character" style={{ width: `${value.width}%`, marginInline: 'auto' }}
    data-playing={playing} data-action={value.action} onAnimationEnd={() => { if (!preview && value.loop === 'once') setEnded(true); }}>
    <svg viewBox="0 0 120 120" role="img" aria-label={value.alt} style={{ display: 'block', width: '100%' }}>
      <g transform={value.direction === 'left' ? 'translate(120 0) scale(-1 1)' : undefined}>
        <ellipse cx="60" cy="108" rx={faceOnly ? 0 : 26} ry="4" fill="#0f172a" opacity=".1" />
        <g className="lrc-body" style={motion(bodyAction)}>
          {!faceOnly && <>
            <g style={stride ? motion('stride', 'alternate', 'center top') : undefined}>
              <path d="M54 78l-6 15-12 7" fill="none" stroke={pants} strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
              <ellipse cx="34" cy="101" rx="7" ry="3.6" fill={shoes} />
            </g>
            <g style={stride ? motion('stride', 'alternate-reverse', 'center top') : undefined}>
              <path d="M64 78l6 15 12 7" fill="none" stroke={pants} strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
              <ellipse cx="86" cy="101" rx="7" ry="3.6" fill={shoes} />
            </g>
            <rect x="52" y="44" width="16" height="9" rx="3" fill={skin} />
            <g style={value.action === 'run' ? motion('stride', 'alternate', 'center top') : undefined}>
              <path d={think ? 'M50 57l-10 12 13-23' : 'M50 57l-16 13'} fill="none" stroke={sleeve} strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx={think ? 53 : 33} cy={think ? 45 : 71} r="4.2" fill={hand} />
            </g>
            <rect x="47" y="49" width="26" height="32" rx="9" fill={shirt} />
            <path d="M54 49q6 7 12 0" fill="none" stroke="#fff" strokeOpacity=".55" strokeWidth="2" strokeLinecap="round" />
            {value.hero === 'worker' && <path d="M47 70h26" stroke="#fff" strokeOpacity=".7" strokeWidth="3" />}
            {value.hero === 'robot' && <circle cx="60" cy="64" r="3.6" fill="var(--color-primary)" />}
            <g style={wave || value.action === 'run' ? motion('stride', 'alternate-reverse', wave ? 'left center' : 'center top') : undefined}>
              <path d={wave ? 'M70 57l15 3 6-16' : 'M70 57l16 13'} fill="none" stroke={sleeve} strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx={wave ? 91 : 87} cy={wave ? 43 : 71} r="4.2" fill={hand} />
              {value.action === 'thumbsUp' && <path d="M91 40l-1-7" stroke={hand} strokeWidth="4.5" strokeLinecap="round" />}
            </g>
          </>}
          <g transform={faceOnly ? 'translate(-48 -4) scale(1.8)' : undefined}>
            {value.hero === 'robot' ? <>
              <path d="M60 18v-6" stroke="#64748b" strokeWidth="2.5" strokeLinecap="round" /><circle cx="60" cy="10.5" r="3.2" fill="var(--color-primary)" />
              <rect x="41" y="18" width="38" height="35" rx="10" fill="#cbd5e1" stroke="#94a3b8" strokeWidth="1.5" />
              <rect x="46" y="25" width="28" height="15" rx="7.5" fill="#1e293b" />
            </> : <>
              {!faceOnly && <><circle cx="42" cy="37" r="3.6" fill={skin} /><circle cx="78" cy="37" r="3.6" fill={skin} /></>}
              <circle cx="60" cy="35" r="18" fill={faceOnly ? '#ffd467' : skin} stroke={faceOnly ? '#f0a800' : undefined} strokeWidth={faceOnly ? 1.2 : undefined} />
              {value.hero === 'person' && <path d="M42 34c-2-14 7-21 18-21s20 7 18 21c-3-8-8-11-18-11s-15 3-18 11z" fill="#3b2a20" />}
              {value.hero === 'worker' && <><path d="M41 33h38a19 19 0 0 0-38 0z" fill="#fbbf24" /><rect x="38" y="31" width="44" height="4.5" rx="2.2" fill="#f59e0b" /></>}
              {!sad && value.action !== 'surprise' && <><circle cx="50" cy="42" r="3" fill="#f4978e" opacity=".55" /><circle cx="70" cy="42" r="3" fill="#f4978e" opacity=".55" /></>}
            </>}
            {value.hero === 'robot' ? <g fill="#67e8f9">
              <circle cx="54" cy="32.5" r="3" /><circle style={value.action === 'wink' ? motion('wink') : undefined} cx="66" cy="32.5" r="3" />
              {value.action === 'surprise' ? <circle cx="60" cy="46" r="3.5" fill="#1e293b" /> : <path d={happy ? 'M53 44q7 7 14 0' : sad ? 'M54 48q6-6 12 0' : 'M54 45h12'} stroke="#1e293b" strokeWidth="2.2" fill="none" strokeLinecap="round" />}
            </g> : <g fill="#273040">
              <circle cx="54" cy="36" r="2.4" /><g style={value.action === 'wink' ? motion('wink') : undefined}><circle cx="66" cy="36" r="2.4" /></g>
              <circle cx="54.8" cy="35.2" r=".8" fill="#fff" /><circle cx="66.8" cy="35.2" r=".8" fill="#fff" />
              <path d={sad ? 'M50 32.5l6-2.5M70 32.5l-6-2.5' : value.action === 'surprise' ? 'M50.5 29.5q3.5-2.5 7 0M62.5 29.5q3.5-2.5 7 0' : 'M50.5 31q3.5-1.8 7 0M62.5 31q3.5-1.8 7 0'} stroke="#273040" strokeOpacity=".8" strokeWidth="1.6" fill="none" strokeLinecap="round" />
              {value.action === 'surprise' ? <ellipse cx="60" cy="45" rx="3.2" ry="4.2" /> :
                <path d={happy ? 'M53 42q7 9 14 0' : sad ? 'M55 46.5q5-7 10 0' : 'M56 44.5q4 2 8 0'} stroke="#273040" strokeWidth="2" fill="none" strokeLinecap="round" />}
            </g>}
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
      {CHARACTER_HEROES.map((hero) => <button key={hero} type="button" className="admin-btn admin-btn--secondary" aria-pressed={hero === value.hero}
        onClick={() => set({ hero, alt: rawAlt === t('longreadVisual.new.hero') || rawAlt === t(`longreadCharacter.${value.hero}`) ? t(`longreadCharacter.${hero}`) : rawAlt })}>{t(`longreadCharacter.${hero}`)}</button>)}
    </fieldset>
    <fieldset className="lrc-choices">
      <legend>{t('longreadCharacter.actionLabel')}</legend>
      {CHARACTER_ACTIONS.map((action) => <button key={action} type="button" className="admin-btn admin-btn--secondary" aria-pressed={action === value.action}
        onClick={() => set({ action })}>{t(`longreadCharacter.${action}`)}</button>)}
    </fieldset>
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
