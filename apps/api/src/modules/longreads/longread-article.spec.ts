import { randomUUID } from 'node:crypto';

import { anchoredChapterSchema } from './longreads.schemas.js';
import { ARTICLE_BLOCK_TYPES, ARTICLE_RULES, articleToLongread, longreadToArticle } from './longread-article.js';
import { KNOWN_BLOCK_TYPES, validateBlockContent } from './longread-blocks.js';

const runs = (value: string) => ({ runs: [{ text: value }] });
const id = () => randomUUID();
const plain = [
  { type: 'heading', content: { level: 2, ...runs('Допуск к станку') } },
  { type: 'paragraph', content: runs('Перед работой проверьте ограждение.') },
  { type: 'list', content: { ordered: true, items: [{ level: 1, runs: [{ text: 'Осмотр' }] }, { level: 2, runs: [{ text: 'Ограждение' }] }] } },
  { type: 'quote', content: { ...runs('Безопасность прежде всего'), caption: 'Инструкция' } },
  { type: 'note', content: { ...runs('Не отключайте блокировку'), tone: 'warning' } },
  { type: 'divider', content: {} },
  { type: 'code', content: { language: 'javascript', code: 'run()' } },
  { type: 'image', content: { fileId: id(), alt: 'Станок', caption: 'Общий вид', width: 80, align: 'center' } },
  { type: 'attachments', content: { files: [{ fileId: id(), label: 'Схема' }] } },
  { type: 'audio', content: { fileId: id(), caption: '' } },
  { type: 'table', content: { columns: 2, headerRow: true, rows: [{ cells: [{ runs: [{ text: 'Шаг' }], colSpan: 1, rowSpan: 1, covered: false }, { runs: [{ text: 'Действие' }], colSpan: 1, rowSpan: 1, covered: false }] }] } },
];
const normalised = plain.map((block) => ({ type: block.type, content: (validateBlockContent(block.type, block.content) as { content: unknown }).content }));

describe('longread article format (PR 562)', () => {
  it('decides for every known block type what happens to it in an article, and for nothing else', () => {
    expect(Object.keys(ARTICLE_RULES).sort()).toEqual([...KNOWN_BLOCK_TYPES].sort());
    for (const [type, rule] of Object.entries(ARTICLE_RULES)) expect({ type, inArticle: (ARTICLE_BLOCK_TYPES as readonly string[]).includes(type) }).toEqual({ type, inArticle: rule === 'kept' });
  });

  it('round-trips plain content: longread to article and back gives the same chapters, blocks and content', () => {
    const source = { title: 'Допуск', chapters: [{ title: 'Глава 1', anchor: 'g1', hidden: false, blocks: plain }, { title: 'Глава 2', anchor: 'g2', hidden: false, blocks: [] }] };
    const article = longreadToArticle(source);
    expect(article.report).toEqual([]);
    const back = articleToLongread(article);
    expect(back.title).toBe('Допуск');
    expect(back.chapters.map((chapter) => [chapter.title, chapter.anchor])).toEqual([['Глава 1', 'g1'], ['Глава 2', 'g2']]);
    expect(back.chapters[0]!.blocks.map(({ type, content }) => ({ type, content }))).toEqual(normalised);
    expect(longreadToArticle({ title: back.title, chapters: back.chapters }).sections).toEqual(article.sections);
    for (const chapter of back.chapters) expect(anchoredChapterSchema.safeParse(chapter).success).toBe(true);
  });

  it('turns tabs, columns and accordions into their contents in reading order', () => {
    const inner = (value: string) => ({ id: id(), type: 'paragraph', content: runs(value) });
    const article = longreadToArticle({ title: 'T', chapters: [{ title: 'C', anchor: 'c', blocks: [
      { type: 'tabs', content: { items: [{ id: id(), title: 'Первая', blocks: [inner('один')] }, { id: id(), title: 'Вторая', blocks: [inner('два')] }] } },
      { type: 'columns', content: { count: 2, columns: [{ id: id(), blocks: [inner('слева')] }, { id: id(), blocks: [inner('справа')] }] } },
    ] }] });
    expect(article.sections[0]!.blocks.map((block) => (block.content as { runs: { text: string }[] }).runs[0]!.text)).toEqual(['Первая', 'один', 'Вторая', 'два', 'слева', 'справа']);
    expect(article.report.map((entry) => [entry.type, entry.rule])).toEqual([['tabs', 'flattened'], ['columns', 'flattened']]);
  });

  it('replaces interactive blocks with text and drops "Продолжить"', () => {
    const a = id(), b = id();
    const article = longreadToArticle({ title: 'T', chapters: [{ title: 'C', anchor: 'c', blocks: [
      { type: 'flashcards', content: { perRow: 3, cards: [{ id: id(), front: 'Что делать?', back: 'Остановить' }] } },
      { type: 'timeline', content: { orientation: 'vertical', events: [{ id: id(), label: '2020', title: 'Запуск', text: '' }] } },
      { type: 'dialogue', content: { stepByStep: true, characters: [{ id: a, name: 'Мастер', color: '#2563EB' }, { id: b, name: 'Ученик', color: '#2563EB' }], lines: [{ id: id(), characterId: a, text: 'Готов?' }, { id: id(), characterId: b, text: 'Да' }] } },
      { type: 'linkpreview', content: { url: 'https://news.example.com/a', title: 'Новости', description: 'Правила' } },
      { type: 'exercise', content: { questionId: null, hint: 'Подумайте' } },
      { type: 'continue', content: {} },
    ] }] }, 'ru');
    const texts = article.sections[0]!.blocks.map((block) => JSON.stringify(block.content));
    expect(texts.join(' ')).toContain('Что делать? — Остановить');
    expect(texts.join(' ')).toContain('2020 — Запуск');
    expect(texts.join(' ')).toContain('Мастер: Готов?');
    expect(texts.join(' ')).toContain('https://news.example.com/a');
    expect(texts.join(' ')).toContain('Упражнение. Подумайте');
    expect(article.sections[0]!.blocks.every((block) => (ARTICLE_BLOCK_TYPES as readonly string[]).includes(block.type))).toBe(true);
    expect(article.report.map((entry) => [entry.type, entry.rule])).toEqual([['flashcards', 'described'], ['timeline', 'described'], ['dialogue', 'described'], ['linkpreview', 'described'], ['exercise', 'described'], ['continue', 'dropped']]);
    expect(JSON.stringify(article.report)).not.toContain('Остановить');
    // The result of describing is itself valid longread content, so it can be saved back.
    for (const chapter of articleToLongread(article).chapters) expect(anchoredChapterSchema.safeParse(chapter).success).toBe(true);
  });

  it('describes a gallery, before and after, counters and steps with a picture as text and pictures (PR 594)', () => {
    const file = id();
    const article = longreadToArticle({ title: 'T', chapters: [{ title: 'C', anchor: 'c', blocks: [
      { type: 'gallery', content: { layout: 'carousel', perRow: 3, items: [{ id: id(), fileId: file, alt: 'Насос', decorative: false, caption: 'Машинный зал' }, { id: id(), fileId: file, alt: 'Скрыто', decorative: true, caption: '' }] } },
      { type: 'beforeafter', content: { before: { fileId: file, alt: 'Старый узел', label: 'До' }, after: { fileId: file, alt: 'Новый узел', label: 'После' }, caption: '', start: 50 } },
      { type: 'counters', content: { items: [{ id: id(), kind: 'number', value: 1200, max: 100, decimals: 0, prefix: '', suffix: ' шт.', label: 'Выпуск' }, { id: id(), kind: 'ring', value: 75, max: 100, decimals: 0, prefix: '', suffix: '%', label: 'Качество' }] } },
      { type: 'stepsimage', content: { side: 'end', steps: [{ id: id(), title: 'Откройте вентиль', text: '', fileId: file, alt: 'Вентиль', decorative: false }, { id: id(), title: 'Проверьте давление', text: '', fileId: null, alt: '', decorative: false }] } },
    ] }] }, 'ru');
    const blocks = article.sections[0]!.blocks, all = JSON.stringify(blocks);
    expect(blocks.filter((block) => block.type === 'image')).toHaveLength(5);
    expect(all).toContain('Машинный зал');
    expect(all).toContain('Старый узел');
    expect(all).toContain('Выпуск — 1,200 шт.');
    expect(all).toContain('Качество — 75% / 100');
    expect(all).toContain('Откройте вентиль');
    expect(all).not.toContain('Скрыто');
    expect(article.report.map((entry) => entry.rule)).toEqual(['described', 'described', 'described', 'described']);
    for (const chapter of articleToLongread(article).chapters) expect(anchoredChapterSchema.safeParse(chapter).success).toBe(true);
  });

  it('leaves out hidden chapters and hidden blocks, and reports unknown or broken blocks without their content', () => {
    const article = longreadToArticle({ title: 'T', chapters: [
      { title: 'Скрытая', anchor: 'h', hidden: true, blocks: [{ type: 'paragraph', content: runs('не видно') }] },
      { title: 'Видимая', anchor: 'v', blocks: [{ type: 'paragraph', hidden: true, content: runs('скрыт') }, { type: 'future_block', content: { a: 1 } }, { type: 'paragraph', content: { runs: 'broken' } }, { type: 'paragraph', content: runs('виден') }] },
    ] });
    expect(article.sections.map((section) => section.title)).toEqual(['Видимая']);
    expect(article.sections[0]!.blocks).toHaveLength(1);
    expect(article.report).toEqual([{ section: 0, type: 'future_block', rule: 'unknown' }, { section: 0, type: 'paragraph', rule: 'invalid' }]);
  });

  it('labels the generated text in the language asked for', () => {
    const exercise = (language: 'ru' | 'en' | 'kk' | 'zh') => JSON.stringify(longreadToArticle({ title: 'T', chapters: [{ title: 'C', anchor: 'c', blocks: [{ type: 'exercise', content: {} }] }] }, language).sections[0]!.blocks);
    expect([exercise('ru'), exercise('en'), exercise('kk'), exercise('zh')].map((json) => /Упражнение|Exercise|Жаттығу|练习/.exec(json)?.[0])).toEqual(['Упражнение', 'Exercise', 'Жаттығу', '练习']);
  });
});
