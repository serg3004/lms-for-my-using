import { HELPER_SOUND_PACKS, type HelperPrefs } from '@lms/shared/helper';

type SoundKind = 'click' | 'ok' | 'pop';
type Pack = Record<SoundKind, () => void>;
type Mix = { sound: boolean; volume: number; pack: HelperPrefs['pack'] };

let context: AudioContext | undefined;
let forced = false;
let mix: Mix = { sound: true, volume: 0.7, pack: 'soft' };
export const setSoundMix = (next: Mix) => { mix = next; };

/** One short tone; the browser lets sound start only after the first action of the person, so nothing plays on load. */
function tone(frequency: number, length: number, type: OscillatorType, level: number, delay = 0, to?: number) {
  if (!forced && !mix.sound) return;
  if (mix.volume <= 0) return;
  try {
    const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Context) return;
    context = context ?? new Context();
    if (context.state === 'suspended') void context.resume();
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const start = context.currentTime + delay;
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start);
    if (to) oscillator.frequency.exponentialRampToValueAtTime(to, start + length);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(level * mix.volume * 1.5, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(start);
    oscillator.stop(start + length + 0.03);
  } catch {
    // No sound is not an error: the effect still plays.
  }
}
const arpeggio = (frequencies: number[], type: OscillatorType, length: number, level: number, gap: number) => frequencies.forEach((frequency, index) => tone(frequency, length, type, level, index * gap));

const PACKS: Record<HelperPrefs['pack'], Pack> = {
  soft: { click: () => tone(520, 0.05, 'sine', 0.05), ok: () => arpeggio([660, 880], 'triangle', 0.16, 0.08, 0.09), pop: () => tone(780, 0.07, 'sine', 0.06) },
  arcade: { click: () => tone(880, 0.04, 'square', 0.03), ok: () => arpeggio([523, 784, 1047], 'square', 0.09, 0.045, 0.07), pop: () => tone(1200, 0.05, 'square', 0.03) },
  glass: { click: () => { tone(1568, 0.18, 'sine', 0.04); tone(2349, 0.12, 'sine', 0.02); }, ok: () => arpeggio([1319, 1760, 2093], 'sine', 0.35, 0.05, 0.08), pop: () => tone(1760, 0.12, 'sine', 0.04) },
  drops: { click: () => tone(900, 0.09, 'sine', 0.06, 0, 350), ok: () => { tone(700, 0.12, 'sine', 0.07, 0, 1400); tone(1000, 0.14, 'sine', 0.06, 0.1, 1800); }, pop: () => tone(600, 0.08, 'sine', 0.06, 0, 1100) },
  space: { click: () => tone(300, 0.12, 'sawtooth', 0.03, 0, 900), ok: () => tone(400, 0.28, 'sawtooth', 0.04, 0, 1600), pop: () => tone(240, 0.1, 'triangle', 0.05, 0, 700) },
};
export const SOUND_PACKS = HELPER_SOUND_PACKS;

/** `preview` plays even when the sound is switched off: a person who listens to a pack wants to hear it. */
export function playSound(kind: SoundKind, pack: HelperPrefs['pack'] = mix.pack, preview = false) {
  forced = preview;
  try { PACKS[pack][kind](); } finally { forced = false; }
}
