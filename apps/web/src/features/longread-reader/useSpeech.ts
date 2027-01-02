import { useEffect, useRef, useState, type RefObject } from 'react';

function chapterSpeech(article: HTMLElement, title: string): string {
  const body = article.querySelector('.lr-chapter-body');
  const pieces = [title, '\n'];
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

/** The text cut into pieces a voice can take at once, at the end of a sentence or a word. */
const passagesOf = (text: string): string[] => text.match(/.{1,200}(?:[.!?。！？]|\s+|$)|.{1,200}/gu) ?? [];

function utteranceOf(text: string, voice: SpeechSynthesisVoice, speed: number) {
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = voice.lang;
  utterance.voice = voice;
  utterance.rate = speed;
  return utterance;
}

type State = 'idle' | 'playing' | 'paused' | 'error';
type Utterance = RefObject<SpeechSynthesisUtterance | null>;

/** A local voice of the reader's language; reading stops when the language changes or the chapter is left. */
function useLocalVoice(lang: string, active: Utterance, setState: (state: State) => void) {
  const [voice, setVoice] = useState<SpeechSynthesisVoice>();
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
  }, [lang, active, setState]);

  return voice;
}

/** Reading the chapter aloud passage by passage. */
export function useSpeech(article: RefObject<HTMLElement | null>, title: string, lang: string) {
  const [rate, setRate] = useState(1);
  const [state, setState] = useState<State>('idle');
  const active = useRef<SpeechSynthesisUtterance | null>(null);
  const position = useRef(0);
  const passages = useRef<string[]>([]);
  const voice = useLocalVoice(lang, active, setState);

  function speak(speed: number) {
    const text = passages.current[position.current];
    if (!text || !voice) { setState('idle'); return; }
    const utterance = utteranceOf(text, voice, speed);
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
    const text = article.current ? chapterSpeech(article.current, title) : '';
    passages.current = passagesOf(text);
    position.current = 0;
    speak(rate);
  }

  function stop() {
    active.current = null;
    window.speechSynthesis.cancel();
    setState('idle');
  }

  const running = state === 'playing' || state === 'paused';
  function changeRate(speed: number) {
    setRate(speed);
    if (!running) return;
    const paused = state === 'paused';
    stop();
    if (paused) setState('paused');
    else speak(speed);
  }
  function press() {
    if (state === 'playing') { window.speechSynthesis.pause(); setState('paused'); }
    else if (state === 'paused' && active.current) { window.speechSynthesis.resume(); setState('playing'); }
    else if (state === 'paused') speak(rate);
    else start();
  }

  return { voice, rate, state, running, changeRate, press, stop };
}
