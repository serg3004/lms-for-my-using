import { describe, expect, it } from 'vitest';
import { incompleteLongreadLanguages, localizeLongread, longreadTranslationFields, remapLongreadTranslations, type LongreadTranslations } from './longread-translations.js';

const chapter = {
  anchor: 'intro', title: 'Начало', blocks: [
    { id: 'heading', type: 'heading', schemaVersion: 1, content: { level: 2, runs: [{ text: 'Правила', href: '#practice', bold: true }] } },
    { id: 'continue', type: 'continue', schemaVersion: 1, content: { label: 'Далее', mode: 'correct', minViewSeconds: 5 } },
    { id: 'picture', type: 'image', schemaVersion: 1, content: { fileId: 'shared-file', alt: 'Схема', caption: '<strong>Подпись</strong>' } },
    { id: 'hidden', type: 'paragraph', schemaVersion: 1, hidden: true, content: { runs: [{ text: 'Скрыто' }] } },
  ],
};
const translations: LongreadTranslations = { primary: 'ru', versions: { en: {
  'intro/title': { source: 'Начало', text: 'Introduction' },
  'intro/heading/content/runs/0/text': { source: 'Правила', text: 'Rules' },
  'intro/continue/content/label': { source: 'Далее', text: 'Continue' },
  'intro/picture/content/alt': { source: 'Устаревшее описание', text: 'Old diagram' },
  'intro/picture/content/caption': { source: 'Подпись', text: '<diagram>' },
} } };

describe('longread translations', () => {
  it('projects current text onto the shared structure and flags missing or stale fields', () => {
    expect(longreadTranslationFields(chapter)).toHaveLength(5);
    const localized = localizeLongread(translations, 'en', [chapter], undefined);
    expect(localized.fallbackChapters).toEqual(['intro']);
    expect(localized.chapters[0]).toMatchObject({ title: 'Introduction', anchor: 'intro', blocks: [
      { id: 'heading', content: { level: 2, runs: [{ text: 'Rules', href: '#practice', bold: true }] } },
      { id: 'continue', content: { label: 'Continue', mode: 'correct', minViewSeconds: 5 } },
      { id: 'picture', content: { fileId: 'shared-file', alt: 'Схема', caption: '<span>&lt;diagram&gt;</span>' } },
      chapter.blocks[3],
    ] });
    expect(incompleteLongreadLanguages(translations, [chapter])).toEqual([{ language: 'en', missing: 1 }]);
    expect(localizeLongread(translations, 'zh', [chapter], undefined)).toMatchObject({ chapters: [chapter], fallbackChapters: ['intro'] });
  });

  it('keeps translations attached to the same block after assigning new IDs', () => {
    const copied = remapLongreadTranslations(translations, new Map([['heading', 'copied-heading']]));
    const newChapter = { ...chapter, blocks: chapter.blocks.map((block) => block.id === 'heading' ? { ...block, id: 'copied-heading' } : block).reverse() };
    expect(localizeLongread(copied, 'en', [newChapter], undefined).chapters[0]?.blocks.at(-1)?.content).toMatchObject({ runs: [{ text: 'Rules' }] });
  });
});
