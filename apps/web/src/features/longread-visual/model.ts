import { parseVisualBlock, VISUAL_BLOCK_TYPES, MARKER_ICONS, type VisualBlockType } from '@lms/shared/longread-visual';

export { VISUAL_BLOCK_TYPES, MARKER_ICONS, type VisualBlockType };
export const isVisualType = (type: string): type is VisualBlockType => (VISUAL_BLOCK_TYPES as readonly string[]).includes(type);
/** The same strict rules as the server: what does not pass is neither saved nor drawn. */
export const visualContentValid = (type: string, content: unknown) => isVisualType(type) && parseVisualBlock(type, content) !== null;
export { parseVisualBlock };

export const ICON_GLYPHS: Record<typeof MARKER_ICONS[number], string> = { info: 'i', warning: '!', check: '✓', star: '★', question: '?' };
export const newId = () => crypto.randomUUID();

/** `text(key, n)` gives the localised starter text, so a new block is valid (and saved) before the author types anything. */
export function newVisualContent(type: VisualBlockType, text: (key: string, number: number) => string = (key, number) => `${key} ${number}`): Record<string, unknown> {
  switch (type) {
    case 'markedimage': return { fileId: null, alt: '', caption: '', markers: [] };
    case 'imagetext': return { fileId: null, alt: '', title: '', body: '', items: [], position: 'center', textColor: 'light', shade: 40, height: 'medium' };
    case 'timeline': return { orientation: 'vertical', events: [1, 2].map((n) => ({ id: newId(), label: text('eventLabel', n), title: text('eventTitle', n), text: '' })) };
    case 'flashcards': return { perRow: 3, cards: [1, 2].map((n) => ({ id: newId(), front: text('front', n), back: text('back', n) })) };
    case 'character': return { alt: text('hero', 1) };
    case 'animation': return { kind: 'image', fileId: null, alt: '', decorative: false, caption: '', width: 100, align: 'center', loop: 'loop' };
    case 'gallery': return { layout: 'grid', perRow: 3, items: [{ id: newId(), fileId: null, alt: '', decorative: false, caption: '' }] };
    case 'beforeafter': return { before: { fileId: null, alt: '', label: '' }, after: { fileId: null, alt: '', label: '' }, caption: '', start: 50 };
    case 'counters': return { items: [{ id: newId(), kind: 'number', value: 100, max: 100, decimals: 0, prefix: '', suffix: '', label: text('counterLabel', 1) }] };
    case 'stepsimage': return { side: 'end', steps: [1, 2, 3].map((n) => ({ id: newId(), title: text('stepTitle', n), text: '', fileId: null, alt: '', decorative: false })) };
    case 'reaction': return { question: text('reactionQuestion', 1), emojis: ['👍', '🔥', '🤔', '❤️'] };
    case 'linkpreview': return { url: null, title: '', description: '', siteName: '', imageUrl: null };
    case 'dialogue': { const a = newId(), b = newId(); return { stepByStep: true, characters: [{ id: a, name: text('character', 1), color: '#2563EB' }, { id: b, name: text('character', 2), color: '#B45309' }], lines: [{ id: newId(), characterId: a, text: text('line', 1) }, { id: newId(), characterId: b, text: text('line', 2) }] }; }
  }
}
/** Positions of the editor lists: a copy with `index` moved by `delta` (unchanged at the ends). */
export function moved<T>(items: T[], index: number, delta: number): T[] {
  const target = index + delta; if (target < 0 || target >= items.length) return items;
  const next = [...items]; const [item] = next.splice(index, 1); next.splice(target, 0, item!); return next;
}
export const percent = (value: number) => Math.round(Math.min(100, Math.max(0, value)) * 10) / 10;
