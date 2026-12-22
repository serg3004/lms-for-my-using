import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useOptionalSession } from '../../shared/session.js';
import { playClickEffect } from './effects.js';
import { adoptProfileHelper, getHelperState, stopHelperSync, useHelper, useNarrowScreen } from './helperPrefs.js';
import { Mascot, type Mood } from './mascots.js';
import { playSound, setSoundMix } from './sound.js';

const BASE_WIDTH = 84;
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

  // The helper never takes a click from the page, so it speaks by itself now and then.
  useEffect(() => {
    // An automated browser (tests, screenshots) must see the same page every time, so the helper stays quiet there.
    if (!present || navigator.webdriver) return undefined;
    const speak = () => say(Math.random() < 0.25 ? t('helper.hello', { name: t(`helper.mascot.${getHelperState().mascot}.0`) }) : t(`helper.tips.${Math.floor(Math.random() * TIPS)}`), 'wow');
    const first = setTimeout(speak, 6000);
    const every = setInterval(speak, 90000);
    return () => { clearTimeout(first); clearInterval(every); };
  }, [present, t]);

  useEffect(() => () => clearTimeout(timer.current), []);

  if (!present) return null;

  function say(text: string, mood: Mood) {
    setSaid({ text, mood });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setSaid(null), 3800);
  }

  const inset = 'max(12px, env(safe-area-inset-right, 0px))';
  const place = {
    ...(helper.corner.endsWith('r') ? { right: inset } : { left: inset }),
    ...(helper.corner.startsWith('b') ? { bottom: 'calc(12px + env(safe-area-inset-bottom, 0px))' } : { top: '72px' }),
  };

  return helper.show && (!narrow || helper.phone) ? (
    <div className="hp-mascot" ref={box} style={{ position: 'fixed', zIndex: 50, display: 'flex', alignItems: 'flex-end', flexDirection: helper.corner.endsWith('r') ? 'row-reverse' : 'row', gap: 6, pointerEvents: 'none', ...place }}>
      <div className={`hp-mascot__btn${helper.motion ? ' hp-bob' : ''}`} data-helper-mascot="" style={{ width: BASE_WIDTH * helper.size }}>
        <Mascot id={helper.mascot} mood={said?.mood ?? 'happy'} />
      </div>
      <div aria-live="polite" className={`hp-bubble${said ? ' hp-bubble--on' : ''}`}>{said?.text ?? ''}</div>
    </div>
  ) : null;
}
