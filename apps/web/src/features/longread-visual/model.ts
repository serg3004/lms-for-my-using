import { parseVisualBlock, VISUAL_BLOCK_TYPES, MARKER_ICONS, type VisualBlockType } from '@lms/shared/longread-visual';

export { VISUAL_BLOCK_TYPES, MARKER_ICONS, type VisualBlockType };
export const isVisualType = (type: string): type is VisualBlockType => (VISUAL_BLOCK_TYPES as readonly string[]).includes(type);
/** The same strict rules as the server: what does not pass is neither saved nor drawn. */
export const visualContentValid = (type: string, content: unknown) => isVisualType(type) && parseVisualBlock(type, content) !== null;
export { parseVisualBlock };

export const ICON_GLYPHS: Record<typeof MARKER_ICONS[number], string> = { info: 'i', warning: '!', check: '✓', star: '★', question: '?' };
export const newId = () => crypto.randomUUID();

type Starter = (key: string, number: number) => string;
const numbered = <T,>(values: readonly T[], make: (value: T, number: number) => Record<string, unknown>) => values.map((value, index) => ({ id: newId(), ...make(value, index + 1) }));
const noPicture = { fileId: null, alt: '' };

/** The starting content of each block type, so a new block is valid (and saved) before the author types anything. */
const STARTERS: Record<VisualBlockType, (text: Starter) => Record<string, unknown>> = {
  markedimage: () => ({ ...noPicture, caption: '', markers: [] }),
  imagetext: () => ({ ...noPicture, title: '', body: '', items: [], position: 'center', textColor: 'light', shade: 40, height: 'medium' }),
  timeline: (text) => ({ orientation: 'vertical', events: numbered([1, 2], (_, n) => ({ label: text('eventLabel', n), title: text('eventTitle', n), text: '' })) }),
  flashcards: (text) => ({ perRow: 3, cards: numbered([1, 2], (_, n) => ({ front: text('front', n), back: text('back', n) })) }),
  character: (text) => ({ alt: text('hero', 1) }),
  animation: () => ({ kind: 'image', ...noPicture, decorative: false, caption: '', width: 100, align: 'center', loop: 'loop' }),
  gallery: () => ({ layout: 'grid', perRow: 3, items: [{ id: newId(), ...noPicture, decorative: false, caption: '' }] }),
  beforeafter: () => ({ before: { ...noPicture, label: '' }, after: { ...noPicture, label: '' }, caption: '', start: 50 }),
  counters: (text) => ({ items: [{ id: newId(), kind: 'number', value: 100, max: 100, decimals: 0, prefix: '', suffix: '', label: text('counterLabel', 1) }] }),
  stepsimage: (text) => ({ side: 'end', steps: numbered([1, 2, 3], (_, n) => ({ title: text('stepTitle', n), text: '', ...noPicture, decorative: false })) }),
  reaction: (text) => ({ question: text('reactionQuestion', 1), emojis: ['👍', '🔥', '🤔', '❤️'] }),
  chart: (text) => ({ kind: 'bar', title: '', unit: '', items: numbered([40, 65, 90], (value, n) => ({ label: text('chartLabel', n), value })) }),
  diagram: (text) => ({ kind: 'process', items: numbered([1, 2, 3], (_, n) => ({ title: text('stepTitle', n), text: '' })) }),
  iconcards: (text) => ({ perRow: 3, items: numbered(['shield', 'clock', 'star'], (icon, n) => ({ icon, title: text('cardTitle', n), text: '' })) }),
  artwork: () => ({ art: 'safety', alt: '', caption: '', width: 60, align: 'center' }),
  panorama: (text) => ({ scenes: [{ id: newId(), title: text('sceneTitle', 1), ...noPicture, points: [] }], caption: '' }),
  scenario: (text) => {
    const end = newId();
    const answer = (key: 'scenarioGood' | 'scenarioBad', outcome: 'good' | 'bad', next: string | null) => ({ id: newId(), label: text(key, 1), feedback: text(`${key}Why`, 1), outcome, next });
    const step = (id: string, key: string, choices: unknown[]) => ({ id, speaker: text('scenarioClient', 1), text: text(key, 1), choices });
    return { title: '', steps: [step(newId(), 'scenarioAsk', [answer('scenarioGood', 'good', end), answer('scenarioBad', 'bad', null)]), step(end, 'scenarioThanks', [])] };
  },
  linkpreview: () => ({ url: null, title: '', description: '', siteName: '', imageUrl: null }),
  dialogue: (text) => {
    const a = newId(), b = newId();
    return { stepByStep: true, characters: [{ id: a, name: text('character', 1), color: '#2563EB' }, { id: b, name: text('character', 2), color: '#B45309' }], lines: [{ id: newId(), characterId: a, text: text('line', 1) }, { id: newId(), characterId: b, text: text('line', 2) }] };
  },
};

/** `text(key, n)` gives the localised starter text. */
export function newVisualContent(type: VisualBlockType, text: Starter = (key, number) => `${key} ${number}`): Record<string, unknown> {
  return STARTERS[type](text);
}
/** Positions of the editor lists: a copy with `index` moved by `delta` (unchanged at the ends). */
export function moved<T>(items: T[], index: number, delta: number): T[] {
  const target = index + delta; if (target < 0 || target >= items.length) return items;
  const next = [...items]; const [item] = next.splice(index, 1); next.splice(target, 0, item!); return next;
}
export const percent = (value: number) => Math.round(Math.min(100, Math.max(0, value)) * 10) / 10;
