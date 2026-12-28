import type { ArtworkId, LibraryIcon } from '@lms/shared/longread-visual';
import { LONGREAD_SCHEMA_VERSION, validateBlockContent } from '../longread-blocks.js';
import type { TemplateChapter } from '../longread-template-content.js';

/**
 * Stage 28.11: the pieces a ready-made template is built from. Every block is checked by the block rules as it is made, so a template
 * holds exactly what a saved longread would. Nothing here needs a file: pictures are the platform's own illustrations.
 */
export type Rows = readonly (readonly string[])[];
export type TemplateBlock = TemplateChapter['blocks'][number];

const runs = (text: string) => [{ text }];

export function templateKit() {
  let used = 0;
  const id = () => `00000000-0000-4000-8000-${String(used += 1).padStart(12, '0')}`;
  const block = (type: string, content: object): TemplateBlock => {
    const checked = validateBlockContent(type, content, undefined);
    if (!checked.ok) throw new Error(`Template block ${type}: ${checked.message}`);
    return { type, schemaVersion: LONGREAD_SCHEMA_VERSION, title: null, hidden: false, content: checked.content } as TemplateBlock;
  };
  const slot = (text: string) => [{ id: id(), type: 'paragraph', content: { runs: runs(text) } }];
  const items = (rows: Rows) => rows.map((row) => ({ id: id(), title: row[0]!, blocks: slot(row[1]!) }));
  return {
    chapter: (title: string, ...blocks: TemplateBlock[]): TemplateChapter => ({ title, hidden: false, blocks }),
    text: (value: string) => block('paragraph', { runs: runs(value) }),
    heading: (value: string) => block('heading', { runs: runs(value), level: 2 }),
    list: (values: readonly string[], marker?: 'check' | 'arrow' | 'star') => block('list', { ordered: false, ...(marker ? { marker } : {}), items: values.map((value) => ({ level: 1, runs: runs(value) })) }),
    note: (value: string, tone: 'info' | 'success' | 'warning' | 'danger' = 'info') => block('note', { runs: runs(value), tone }),
    quote: (value: string, caption: string) => block('quote', { runs: runs(value), caption }),
    divider: (style: 'dots' | 'wave' | 'slant') => block('divider', { style }),
    art: (art: ArtworkId, alt: string, width = 100) => block('artwork', { art, alt, width }),
    cards: (icons: readonly LibraryIcon[], rows: Rows) => block('iconcards', { perRow: Math.min(4, Math.max(2, rows.length)), items: rows.map((row, index) => ({ id: id(), icon: icons[index], title: row[0], text: row[1] ?? '' })) }),
    diagram: (kind: 'process' | 'cycle' | 'pyramid', rows: Rows) => block('diagram', { kind, items: rows.map((row) => ({ id: id(), title: row[0], text: row[1] ?? '' })) }),
    chart: (kind: 'bar' | 'pie' | 'line', title: string, unit: string, labels: readonly string[], values: readonly number[]) => block('chart', { kind, title, unit, items: labels.map((label, index) => ({ id: id(), label, value: values[index] })) }),
    timeline: (rows: Rows) => block('timeline', { events: rows.map((row) => ({ id: id(), label: row[0], title: row[1], text: row[2] ?? '' })) }),
    table: (rows: Rows) => block('table', { columns: rows[0]!.length, headerRow: true, rows: rows.map((row) => ({ cells: row.map((cell) => ({ runs: runs(cell) })) })) }),
    accordion: (rows: Rows) => block('accordion', { items: items(rows) }),
    tabs: (rows: Rows) => block('tabs', { items: items(rows) }),
    cardsToTurn: (rows: Rows) => block('flashcards', { perRow: Math.min(3, rows.length), cards: rows.map((row) => ({ id: id(), front: row[0], back: row[1] })) }),
    /** Two people talk; the lines alternate, the first name starts. */
    dialogue: (names: readonly string[], lines: readonly string[]) => {
      const characters = names.map((name, index) => ({ id: id(), name, color: ['#2563EB', '#B45309'][index] }));
      return block('dialogue', { stepByStep: true, characters, lines: lines.map((line, index) => ({ id: id(), characterId: characters[index % characters.length]!.id, text: line })) });
    },
    walker: (action: 'wave' | 'walk' | 'think' | 'thumbsUp' | 'celebrate', alt: string) => block('character', { hero: 'worker', action, alt, width: 30 }),
    reaction: (question: string) => block('reaction', { question, emojis: ['👍', '🤔', '❓'] }),
    counters: (values: readonly number[], rows: Rows) => block('counters', { items: rows.map((row, index) => ({ id: id(), value: values[index], suffix: row[0], label: row[1] })) }),
  };
}
export type TemplateKit = ReturnType<typeof templateKit>;
