import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';

import { useOptionalSession } from '../../shared/session.js';
import { playClickEffect } from './effects.js';
import { adoptProfileHelper, getHelperState, stopHelperSync, updateHelper, useHelper, useNarrowScreen, type HelperPos } from './helperPrefs.js';
import { Mascot, type Mood } from './mascots.js';
import { playSound, setSoundMix } from './sound.js';

const BASE_WIDTH = 84;
const widthOn = (narrow: boolean) => (narrow ? 62 : BASE_WIDTH);
const TIPS = 5;
const MOVED = 5;
const share = (value: number, whole: number) => Math.min(1, Math.max(0, value / Math.max(1, whole)));

/** Tap effect and sound on every click of the page, and the eyes that follow the pointer. */
function useTapAndEyes(present: boolean, box: RefObject<HTMLDivElement | null>) {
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
  }, [present, box]);
}

/** What the helper says: a hint bubble that stays a few seconds, and a word of its own now and then. */
function useSpeech(present: boolean) {
  const { t } = useTranslation();
  const [said, setSaid] = useState<{ text: string; mood: Mood } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const say = useCallback((text: string, mood: Mood) => {
    setSaid({ text, mood });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setSaid(null), 3800);
  }, []);
  const tip = useCallback(() => say(t(`helper.tips.${Math.floor(Math.random() * TIPS)}`), 'wow'), [say, t]);

  // The helper never takes a click from the page, so it speaks by itself now and then.
  useEffect(() => {
    // An automated browser (tests, screenshots) must see the same page every time, so the helper stays quiet there.
    if (!present || navigator.webdriver) return undefined;
    const speak = () => {
      if (Math.random() < 0.25) say(t('helper.hello', { name: t(`helper.mascot.${getHelperState().mascot}.0`) }), 'wow');
      else tip();
    };
    const first = setTimeout(speak, 6000);
    const every = setInterval(speak, 90000);
    return () => { clearTimeout(first); clearInterval(every); };
  }, [present, say, tip, t]);

  useEffect(() => () => clearTimeout(timer.current), []);
  return { said, tip };
}

/** Dragging the helper: the place while it is held, and the place kept when it is let go; a tap without moving gives a hint. */
function useDrag(onTap: () => void) {
  const [live, setLive] = useState<HelperPos | null>(null);
  const grab = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const centre = (event: ReactPointerEvent): HelperPos => ({ x: share(event.clientX, window.innerWidth), y: share(event.clientY, window.innerHeight) });
  return {
    live,
    handlers: {
      onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => {
        if (event.button > 0) return;
        event.currentTarget.setPointerCapture?.(event.pointerId);
        grab.current = { x: event.clientX, y: event.clientY, moved: false };
      },
      onPointerMove: (event: ReactPointerEvent<HTMLDivElement>) => {
        const held = grab.current;
        if (!held || (!held.moved && Math.hypot(event.clientX - held.x, event.clientY - held.y) < MOVED)) return;
        held.moved = true;
        setLive(centre(event));
      },
      onPointerUp: (event: ReactPointerEvent<HTMLDivElement>) => {
        const held = grab.current;
        grab.current = null;
        if (!held) return;
        if (held.moved) { updateHelper({ pos: centre(event) }); setLive(null); return; }
        onTap();
      },
      onPointerCancel: () => { grab.current = null; setLive(null); },
    },
  };
}

/** Where the helper stands: a corner until the person drags it; then the centre of the helper as a share of the window. */
function standingPlace(at: HelperPos | null, corner: string, width: number, narrow: boolean): CSSProperties {
  if (at) {
    return { left: `clamp(8px, calc(${(at.x * 100).toFixed(2)}vw - ${width / 2}px), calc(100vw - ${width + 8}px))`, top: `clamp(8px, calc(${(at.y * 100).toFixed(2)}vh - ${(width * 1.1) / 2}px), calc(100vh - ${width * 1.1 + 8}px))` };
  }
  return {
    ...(corner.endsWith('r') ? { right: 'max(12px, env(safe-area-inset-right, 0px))' } : { left: 'max(12px, env(safe-area-inset-right, 0px))' }),
    // The bottom bar of the app is under it: admin.css sets --hp-lift wherever that bar is on the screen.
    ...(corner.startsWith('b') ? { bottom: `calc(12px + var(--hp-lift, ${narrow ? 72 : 0}px) + env(safe-area-inset-bottom, 0px))` } : { top: '72px' }),
  };
}

/**
 * Stage 27.20: the helper that stands on every screen of the signed-in app, the effect and the sound of a tap.
 * It can be dragged anywhere (a window setting puts it back); a tap on it gives a hint. The person's choice comes from the profile (see helperPrefs.ts).
 */
export function HelperLayer() {
  const session = useOptionalSession();
  const helper = useHelper();
  const narrow = useNarrowScreen();
  const user = session?.currentUser ?? null;
  const box = useRef<HTMLDivElement>(null);
  const present = Boolean(user && !user.kiosk && !user.inspector);
  const { said, tip } = useSpeech(present);
  const drag = useDrag(tip);

  useEffect(() => {
    if (!user) { stopHelperSync(); return undefined; }
    adoptProfileHelper(user.helper);
    return stopHelperSync;
  }, [user]);

  useEffect(() => { setSoundMix({ sound: helper.sound, volume: helper.volume, pack: helper.pack }); }, [helper.sound, helper.volume, helper.pack]);
  useTapAndEyes(present, box);

  if (!present || !helper.show || (narrow && !helper.phone)) return null;

  const width = widthOn(narrow) * helper.size;
  const at = drag.live ?? helper.pos;
  const onRight = at ? at.x >= 0.5 : helper.corner.endsWith('r');
  return (
    <div className="hp-mascot" ref={box} style={{ position: 'fixed', zIndex: 50, display: 'flex', alignItems: 'flex-end', flexDirection: onRight ? 'row' : 'row-reverse', gap: 6, pointerEvents: 'none', ...standingPlace(at, helper.corner, width, narrow) }}>
      <div className={`hp-mascot__btn${helper.motion ? ' hp-bob' : ''}`} data-helper-mascot="" {...drag.handlers} style={{ width }}>
        <Mascot id={helper.mascot} mood={said?.mood ?? 'happy'} />
      </div>
      <div aria-live="polite" className={`hp-bubble${said ? ' hp-bubble--on' : ''}`}>{said?.text ?? ''}</div>
    </div>
  );
}
