import { newBlock, type AddableBlockType, type EditorBlock } from '../longread-editor/model.js';
import type { NestedBlock } from '../longread-editor/composite.js';

/** PR 557: ready-made sets of blocks. They are built from the ordinary blocks of the editor, with no look of their own. */
export const TEMPLATE_IDS = ['intro', 'goals', 'important', 'definition', 'steps', 'faq', 'compare', 'timeline', 'flashcards', 'dialogue', 'summary', 'expert', 'twoColumns', 'tabs', 'safety'] as const;
export type TemplateId = (typeof TEMPLATE_IDS)[number];

export type TemplateTexts = {
  name: string; placeholder: string;
  item: (number: number) => string; itemTitle: (number: number) => string; visualText: (key: string, number: number) => string;
};

export function buildTemplate(id: TemplateId, texts: TemplateTexts): EditorBlock[] {
  const runs = (text: string) => ({ runs: text ? [{ text }] : [] });
  const make = (type: AddableBlockType, content: Record<string, unknown>): EditorBlock => ({ ...newBlock(type, texts.itemTitle, texts.visualText), content });
  const heading = (level = 2) => make('heading', { level, ...runs(texts.name) });
  const paragraph = () => make('paragraph', runs(texts.placeholder));
  const note = (tone: 'info' | 'success' | 'warning') => make('note', { tone, ...runs(texts.placeholder) });
  const list = (ordered: boolean, count = 3) => make('list', { ordered, items: Array.from({ length: count }, (_, index) => ({ level: 1, ...runs(texts.item(index + 1)) })) });
  const nested = (): NestedBlock => ({ id: crypto.randomUUID(), type: 'paragraph', schemaVersion: 1, title: null, hidden: false, content: runs(texts.placeholder) });
  const filled = (type: 'columns' | 'tabs' | 'accordion') => {
    const block = newBlock(type, texts.itemTitle, texts.visualText);
    const content = block.content as { columns?: { blocks: NestedBlock[] }[]; items?: { blocks: NestedBlock[] }[] };
    for (const slot of [...content.columns ?? [], ...content.items ?? []]) slot.blocks = [nested()];
    return block;
  };
  const fresh = (type: AddableBlockType) => newBlock(type, texts.itemTitle, texts.visualText);
  switch (id) {
    case 'intro': return [heading(), paragraph(), note('info')];
    case 'goals': return [heading(), list(false)];
    case 'important': return [heading(), note('warning')];
    case 'definition': return [heading(3), note('info'), paragraph()];
    case 'steps': return [heading(), list(true, 4)];
    case 'faq': return [heading(), filled('accordion')];
    case 'compare': return [heading(), fresh('table')];
    case 'timeline': return [heading(), fresh('timeline')];
    case 'flashcards': return [heading(), fresh('flashcards')];
    case 'dialogue': return [heading(), fresh('dialogue')];
    case 'summary': return [heading(), list(false), note('success')];
    case 'expert': return [make('quote', { ...runs(texts.placeholder), caption: texts.name })];
    case 'twoColumns': return [heading(), filled('columns')];
    case 'tabs': return [heading(), filled('tabs')];
    case 'safety': return [heading(), list(false, 4), note('warning')];
  }
}
