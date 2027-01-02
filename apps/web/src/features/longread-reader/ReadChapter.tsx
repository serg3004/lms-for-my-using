import { useId, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';

import { useSpeech } from './useSpeech.js';

export function ReadChapter({ article, title }: { article: RefObject<HTMLElement | null>; title: string }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? i18n.language ?? '';
  const id = useId();
  const { voice, rate, state, running, changeRate, press, stop } = useSpeech(article, title, lang);

  if (!voice) return null;
  return <details className="lr-reading-preferences">
    <summary className="lr-reader-summary">{t('longreadAccessibility.listen')}</summary>
    <label htmlFor={id}>{t('longreadAccessibility.speechRate')}</label>
    <select id={id} value={rate} onChange={(event) => changeRate(Number(event.target.value))}>
      {[0.75, 1, 1.25, 1.5, 2].map((speed) => <option key={speed} value={speed}>{speed}×</option>)}
    </select>
    <button type="button" className="admin-btn admin-btn--secondary" onClick={press}>{t(state === 'playing' ? 'longreadAccessibility.pause' : state === 'paused' ? 'longreadAccessibility.resume' : 'longreadAccessibility.play')}</button>
    <button type="button" className="admin-btn admin-btn--secondary" disabled={!running} onClick={stop}>{t('longreadAccessibility.stop')}</button>
    {state === 'error' && <p role="status">{t('longreadAccessibility.speechError')}</p>}
  </details>;
}
