import { useEffect, useState } from 'react';

import { sceneDuration, type Scene } from './scenes.js';

export type FilmOptions = { voice: boolean; speed: number; language: string };

export const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window;

/** Turns the scenes: after the voice has read one, or after its time when there is no voice. */
export function useFilm(scenes: Scene[], options: FilmOptions) {
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(true);
  const last = scenes.length - 1;
  const { voice, speed, language } = options;

  useEffect(() => {
    const scene = scenes[index];
    if (!playing || !scene) return;
    const next = () => { if (index < last) setIndex(index + 1); else setPlaying(false); };
    const speaks = voice && canSpeak() && scene.say !== '';
    // A browser voice can fall silent without a word, so the time limit stays as a back-up.
    let timer = window.setTimeout(next, speaks ? sceneDuration(scene, speed) * 2 + 3000 : sceneDuration(scene, speed));
    if (speaks) {
      const phrase = new SpeechSynthesisUtterance(scene.say);
      phrase.lang = language;
      phrase.rate = speed;
      phrase.onend = () => { window.clearTimeout(timer); timer = window.setTimeout(next, 700); };
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(phrase);
    }
    return () => {
      window.clearTimeout(timer);
      if (speaks) window.speechSynthesis.cancel();
    };
  }, [scenes, index, playing, voice, speed, language, last]);

  const go = (to: number) => setIndex(Math.min(last, Math.max(0, to)));
  return { index, playing, go, toggle: () => { if (!playing && index === last) setIndex(0); setPlaying(!playing); } };
}
