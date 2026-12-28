import type { EditorChapter } from '../longread-editor/model.js';
import type { ChecklistMaterial, TestMaterial } from './material.js';

type Block = { type: string; hidden?: boolean; content?: Record<string, unknown> };

/** Every visible block of a chapter, together with the ones inside tabs, accordions, columns and sections. */
function flatten(blocks: readonly Block[]): Block[] {
  return blocks.filter((block) => !block.hidden).flatMap((block) => {
    const content = block.content ?? {};
    const slots = [content, ...(['items', 'columns'] as const).flatMap((key) => (Array.isArray(content[key]) ? content[key] as Record<string, unknown>[] : []))];
    return [block, ...slots.flatMap((slot) => (Array.isArray(slot.blocks) ? flatten(slot.blocks as Block[]) : []))];
  });
}

const plain = (runs: unknown) => (Array.isArray(runs) ? runs.map((run) => String((run as { text?: unknown }).text ?? '')).join('') : '').replace(/\s+/g, ' ').trim();
const listItems = (block: Block) => (block.type === 'list' && Array.isArray(block.content?.items) ? (block.content.items as Array<{ runs?: unknown }>).map((item) => plain(item.runs)).filter(Boolean) : []);
const shown = (chapters: readonly EditorChapter[]) => chapters.filter((chapter) => !chapter.hidden);

/** Each chapter with lists becomes a section, each line of a list an item of the sheet; null when there are no lists. */
export function checklistFrom(chapters: readonly EditorChapter[]): ChecklistMaterial | null {
  const sections = shown(chapters).map((chapter) => ({
    title: chapter.title.slice(0, 200),
    items: flatten(chapter.blocks).flatMap(listItems).map((text) => ({ text: text.slice(0, 2000), points: 10, isRequired: true, photoRequired: false, noteRequired: false })),
  })).filter((section) => section.items.length);
  return sections.length ? { format: 'lms-checklist', sections } : null;
}

const wordPattern = /[\p{L}]{5,}/gu;
const sentenceOf = (text: string) => text.split(/(?<=[.!?])\s+/)[0] ?? '';

/**
 * A question per paragraph: its first sentence with the longest word left out and two other words of the text
 * as wrong answers. A draft for the author to check, at most ten questions.
 */
export function testFrom(chapters: readonly EditorChapter[], ask: (sentence: string) => string): TestMaterial | null {
  const texts = shown(chapters).flatMap((chapter) => flatten(chapter.blocks))
    .filter((block) => ['paragraph', 'quote', 'note'].includes(block.type)).map((block) => plain(block.content?.runs)).filter(Boolean);
  const pool = [...new Set(texts.flatMap((text) => text.match(wordPattern) ?? []).map((word) => word.toLowerCase()))];
  const questions: TestMaterial['questions'] = [];
  for (const text of texts) {
    const sentence = sentenceOf(text);
    const words = sentence.match(wordPattern) ?? [];
    const answer = [...words].sort((a, b) => b.length - a.length)[0];
    if (!answer || sentence.split(' ').length < 4) continue;
    const others = pool.filter((word) => !sentence.toLowerCase().includes(word))
      .sort((a, b) => Math.abs(a.length - answer.length) - Math.abs(b.length - answer.length)).slice(0, 2);
    if (others.length < 2) continue;
    // The right answer takes a different place from question to question.
    const answers = [...others];
    answers.splice(questions.length % 3, 0, answer.toLowerCase());
    const question = ask(sentence.replace(answer, '_____'));
    questions.push({
      type: 'single_choice', title: question.slice(0, 80), text: question, imageUrl: null, points: 1, definition: null, scoringMode: 'all_or_nothing',
      options: answers.map((word) => ({ text: word, imageUrl: null, isCorrect: word === answer.toLowerCase() })),
    });
    if (questions.length === 10) break;
  }
  return questions.length ? { format: 'lms-test', questions } : null;
}
