import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { useOptionalSession } from '../../shared/session.js';
import { playClickEffect } from './effects.js';
import { adoptProfileHelper, getHelperState, stopHelperSync, updateHelper, useHelper, useNarrowScreen } from './helperPrefs.js';
import { Mascot, type Mood } from './mascots.js';
import { playSound, setSoundMix } from './sound.js';

const BASE_WIDTH = 84;
const MARGIN = 4;
const TIPS = 5;

/**
 * Stage 27.20: the helper that stands on every screen of the signed-in app, the effect and the sound of a tap.
 * It can be dragged; a tap on it gives a hint. The person's choice comes from the profile (see helperPrefs.ts).
 */
export function HelperLayer() {
  const { t } = useTranslation();
  const session = useOptionalSession();
  const helper = useHelper();
  const narrow = useNarrowScreen();
  const user = session?.currentUser ?? null;
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; left: number; top: number; moved: boolean } | null>(null);
  const [said, setSaid] = useState<{ text: string; mood: Mood } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const present = Boolean(user && !user.kiosk && !user.inspector);

  useEffect(() => {
    if (!user) { stopHelperSync(); return undefined; }
    adoptProfileHelper(user.helper);
    return stopHelperSync;
  }, [user]);

  useEffect(() => { setSoundMix({ sound: helper.sound, volume: helper.volume, pack: helper.pack }); }, [helper.sound, helper.volume, helper.pack]);

  useEffect(() => {
    if (!present) return undefined;
    let last = 0;
    const tap = (event: PointerEvent) => {
      if (event.button > 0 || !(event.target instanceof Element)) return;
      if (event.target.closest('input,textarea,select,[contenteditable],[data-helper-mascot],iframe')) return;
      const now = performance.now();
      if (now - last < 70) return;
      last = now;
      const current = getHelperState();
      playSound('click');
      playClickEffect(current.clickFx, event.clientX, event.clientY, current.emoji, current.motion);
    };
    const look = (event: PointerEvent) => {
      const element = box.current;
      if (!element) return;
      const rect = element.getBoundingClientRect();
      const dx = event.clientX - (rect.left + rect.width / 2);
      const dy = event.clientY - (rect.top + rect.height / 2);
      const length = Math.hypot(dx, dy) || 1;
      element.style.setProperty('--ex', `${((dx / length) * 2.4).toFixed(1)}px`);
      element.style.setProperty('--ey', `${((dy / length) * 2.4).toFixed(1)}px`);
    };
    document.addEventListener('pointerdown', tap, true);
    window.addEventListener('pointermove', look);
    return () => { document.removeEventListener('pointerdown', tap, true); window.removeEventListener('pointermove', look); };
  }, [present]);

  useEffect(() => () => clearTimeout(timer.current), []);

  if (!present) return null;
  const name = t(`helper.mascot.${helper.mascot}.0`);

  function say(text: string, mood: Mood) {
    setSaid({ text, mood });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setSaid(null), 3800);
  }

  function onDown(event: ReactPointerEvent<HTMLButtonElement>) {
    const rect = box.current?.getBoundingClientRect();
    if (!rect) return;
    drag.current = { x: event.clientX, y: event.clientY, left: rect.left, top: rect.top, moved: false };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }
  function onMove(event: ReactPointerEvent<HTMLButtonElement>) {
    const start = drag.current;
    const element = box.current;
    if (!start || !element) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (!start.moved && Math.hypot(dx, dy) < 7) return;
    start.moved = true;
    const left = Math.max(MARGIN, Math.min(window.innerWidth - element.offsetWidth - MARGIN, start.left + dx));
    const top = Math.max(MARGIN, Math.min(window.innerHeight - element.offsetHeight - MARGIN, start.top + dy));
    Object.assign(element.style, { left: `${left}px`, top: `${top}px`, right: 'auto', bottom: 'auto' });
  }
  function onUp() {
    const start = drag.current;
    const element = box.current;
    drag.current = null;
    if (start?.moved && element) {
      const rect = element.getBoundingClientRect();
      updateHelper({ pos: { x: rect.left / window.innerWidth, y: rect.top / window.innerHeight } });
    }
  }
  function onClick() {
    // A drag ends with a click too; it must not give a hint.
    if (drag.current?.moved) return;
    say(Math.random() < 0.25 ? t('helper.hello', { name }) : t(`helper.tips.${Math.floor(Math.random() * TIPS)}`), 'wow');
    playSound('pop');
  }

  const width = BASE_WIDTH * helper.size;
  const place = helper.pos
    ? { left: `${Math.max(MARGIN, Math.min(window.innerWidth - width - MARGIN, helper.pos.x * window.innerWidth))}px`, top: `${Math.max(MARGIN, Math.min(window.innerHeight - width * 1.1 - MARGIN, helper.pos.y * window.innerHeight))}px` }
    : { right: 'max(12px, env(safe-area-inset-right, 0px))', bottom: 'calc(12px + env(safe-area-inset-bottom, 0px))' };

  return helper.show && (!narrow || helper.phone) ? (
    <div className="hp-mascot" ref={box} style={{ position: 'fixed', zIndex: 50, display: 'flex', alignItems: 'flex-end', flexDirection: 'row-reverse', gap: 6, pointerEvents: 'none', ...place }}>
      <button
        aria-label={t('helper.label', { name })}
        className={`hp-mascot__btn${helper.motion ? ' hp-bob' : ''}`}
        data-helper-mascot=""
        onClick={onClick}
        onPointerCancel={onUp}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        style={{ width, touchAction: 'none' }}
        type="button"
      >
        <Mascot id={helper.mascot} mood={said?.mood ?? 'happy'} />
      </button>
      <div aria-live="polite" className={`hp-bubble${said ? ' hp-bubble--on' : ''}`}>{said?.text ?? ''}</div>
    </div>
  ) : null;
}
