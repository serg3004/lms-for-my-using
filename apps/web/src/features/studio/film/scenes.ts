import type { EditorBlock, EditorChapter } from '../../longread-editor/model.js';

export type Scene =
  | { kind: 'title'; title: string; say: string }
  | { kind: 'chapter'; title: string; number: number; say: string }
  | { kind: 'block'; block: EditorBlock; say: string }
  | { kind: 'end'; title: string; say: string };

/** Blocks a film cannot show: they wait for the reader to press or answer. */
const skipped = new Set(['divider', 'continue', 'exercise']);

const read = (value: unknown): string => {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map(read).filter(Boolean).join(' ');
  if (!value || typeof value !== 'object') return '';
  const node = value as Record<string, unknown>;
  if (Array.isArray(node.runs)) return node.runs.map((run) => String((run as { text?: unknown }).text ?? '')).join('');
  return ['question', 'title', 'text', 'caption', 'alt', 'items', 'label', 'scenes', 'points', 'columns', 'blocks', 'rows', 'cells', 'content'].map((key) => read(node[key])).filter(Boolean).join('. ');
};

/** What the voice says and the subtitles show for a block. */
const narration = (block: EditorBlock) => read(block.content).replace(/\s+/g, ' ').trim();

/** The longread as a film: its name, each chapter with its blocks one by one, and the goodbye. */
export function filmScenes(title: string, chapters: readonly EditorChapter[], goodbye: string): Scene[] {
  const shown = chapters.filter((chapter) => !chapter.hidden);
  return [
    { kind: 'title', title, say: title },
    ...shown.flatMap((chapter, index): Scene[] => [
      { kind: 'chapter', title: chapter.title, number: index + 1, say: chapter.title },
      ...chapter.blocks.filter((block) => !block.hidden && !skipped.has(block.type)).map((block): Scene => ({ kind: 'block', block, say: narration(block) })),
    ]),
    { kind: 'end', title: goodbye, say: goodbye },
  ];
}

/** How long a scene stays when no voice reads it: by the length of its text, at least three seconds. */
export const sceneDuration = (scene: Scene, speed: number) => Math.max(3200, (scene.say.length * 58) / speed + 900);
