import { useEffect, useId, useRef, useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';

function chapterSpeech(article: HTMLElement): string {
  const title = article.querySelector('[data-chapter-title]')?.textContent;
  const body = article.querySelector('.lr-chapter-body');
  const pieces = [title ?? '', '\n'];
  if (!body) return pieces.join('');
  const content = document.createTreeWalker(body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (!(node instanceof HTMLElement)) return node.nodeType === Node.TEXT_NODE ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      if (node.matches('button, input, select, textarea, audio, video, iframe, [aria-hidden="true"], [hidden], .lr-print-media')
        || !node.getClientRects().length || getComputedStyle(node).visibility === 'hidden') return NodeFilter.FILTER_REJECT;
      if (node.parentElement?.matches('details:not([open])') && !node.matches('summary')) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  while (content.nextNode()) {
    const node = content.currentNode;
    if (node.nodeType === Node.TEXT_NODE) pieces.push(node.textContent ?? '');
    else if (node instanceof HTMLImageElement && node.alt) pieces.push(`\n${node.alt}\n`);
    else if (node instanceof HTMLElement && node.matches('br, p, h3, h4, li, pre, summary, figcaption')) pieces.push('\n');
  }
  return pieces.join('');
}

export function ReadChapter({ article }: { article: RefObject<HTMLElement | null> }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? i18n.language ?? '';
  const id = useId();
  const [voice, setVoice] = useState<SpeechSynthesisVoice>();
  const [rate, setRate] = useState(1);
  const [state, setState] = useState<'idle' | 'playing' | 'paused' | 'error'>('idle');
  const active = useRef<SpeechSynthesisUtterance | null>(null);
  const position = useRef(0);
  const passages = useRef<string[]>([]);

  useEffect(() => {
    const synth = window.speechSynthesis;
    if (!synth || typeof window.SpeechSynthesisUtterance !== 'function') return;
    function findVoice() {
      const language = lang.toLowerCase();
      const voices = synth.getVoices().filter((item) => item.localService);
      setVoice(voices.find((item) => item.lang.toLowerCase() === language)
        ?? voices.find((item) => item.lang.toLowerCase().split('-')[0] === language.split('-')[0]));
    }
    setState('idle');
    findVoice();
    synth.addEventListener('voiceschanged', findVoice);
    return () => {
      synth.removeEventListener('voiceschanged', findVoice);
      if (active.current) {
        active.current = null;
        synth.cancel();
      }
    };
  }, [lang]);

  function speak(speed: number) {
    const text = passages.current[position.current];
    if (!text || !voice) { setState('idle'); return; }
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = voice.lang;
    utterance.voice = voice;
    utterance.rate = speed;
    utterance.onend = () => {
      if (active.current !== utterance) return;
      active.current = null;
      position.current += 1;
      speak(speed);
    };
    utterance.onerror = () => {
      if (active.current !== utterance) return;
      active.current = null;
      setState('error');
    };
    active.current = utterance;
    setState('playing');
    window.speechSynthesis.speak(utterance);
  }

  function start() {
    const text = article.current ? chapterSpeech(article.current) : '';
    passages.current = text.match(/.{1,200}(?:[.!?。！？]|\s+|$)|.{1,200}/gu) ?? [];
    position.current = 0;
    speak(rate);
  }

  function stop() {
    active.current = null;
    window.speechSynthesis.cancel();
    setState('idle');
  }

  if (!voice) return null;
  const running = state === 'playing' || state === 'paused';
  return <details className="lr-reading-preferences">
    <summary className="lr-reader-summary">{t('longreadAccessibility.listen')}</summary>
    <label htmlFor={id}>{t('longreadAccessibility.speechRate')}</label>
    <select id={id} value={rate} onChange={(event) => {
      const speed = Number(event.target.value);
      setRate(speed);
      if (running) {
        const paused = state === 'paused';
        stop();
        if (paused) setState('paused');
        else speak(speed);
      }
    }}>
      {[0.75, 1, 1.25, 1.5, 2].map((speed) => <option key={speed} value={speed}>{speed}×</option>)}
    </select>
    <button type="button" className="admin-btn admin-btn--secondary" onClick={() => {
      if (state === 'playing') { window.speechSynthesis.pause(); setState('paused'); }
      else if (state === 'paused' && active.current) { window.speechSynthesis.resume(); setState('playing'); }
      else if (state === 'paused') speak(rate);
      else start();
    }}>{t(state === 'playing' ? 'longreadAccessibility.pause' : state === 'paused' ? 'longreadAccessibility.resume' : 'longreadAccessibility.play')}</button>
    <button type="button" className="admin-btn admin-btn--secondary" disabled={!running} onClick={stop}>{t('longreadAccessibility.stop')}</button>
    {state === 'error' && <p role="status">{t('longreadAccessibility.speechError')}</p>}
  </details>;
}
