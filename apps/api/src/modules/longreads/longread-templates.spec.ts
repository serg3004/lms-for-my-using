import { accentReadable } from '@lms/shared/longread-theme';
import { accessibilityWarnings, checkPublishable } from './longread-publish-check.js';
import { collectFileIds } from '../upload/public.js';
import { BUILT_IN_TEMPLATES, builtInContent, builtInId, findBuiltIn } from './longread-templates.builtin.js';
import { readTemplateContent, sanitizeChapters, sanitizeSettings, templateOutline, TEMPLATE_LANGUAGES, withFreshIds } from './longread-template-content.js';

const FILE = '11111111-1111-4111-8111-111111111111';
const text = (value: string) => ({ runs: [{ text: value }] });
const source = (blocks: { type: string; content: unknown }[]) => [{
  title: 'Глава', hidden: false, background: null,
  blocks: blocks.map(({ type, content }) => ({ type, schemaVersion: 1, title: null, hidden: false, content })),
}];

describe('built-in longread templates (PR 598)', () => {
  it('has eight templates, each in all four languages', () => {
    expect(BUILT_IN_TEMPLATES.map((template) => template.id)).toEqual(['instruction', 'regulation', 'onboarding', 'case', 'fire', 'service', 'product', 'security']);
    for (const template of BUILT_IN_TEMPLATES) {
      for (const language of TEMPLATE_LANGUAGES) {
        const words = template.words[language];
        expect(words.name.trim()).not.toBe('');
        expect(words.description.trim()).not.toBe('');
      }
    }
  });

  it.each(BUILT_IN_TEMPLATES.flatMap((template) => TEMPLATE_LANGUAGES.map((language) => [template.id, language] as const)))('%s in %s passes the block rules and holds no file', (id, language) => {
    const template = BUILT_IN_TEMPLATES.find((item) => item.id === id)!;
    const content = builtInContent(template, language);
    expect(readTemplateContent(content).chapters).toHaveLength(5);
    expect(collectFileIds(content).size).toBe(0);
    expect(accentReadable(template.accent)).toBe(true);
    expect(templateOutline(content).preview).not.toBe('');
  });

  it.each(BUILT_IN_TEMPLATES.map((template) => template.id))('%s has pictures and visual blocks, not only words and lists', (id) => {
    const content = builtInContent(BUILT_IN_TEMPLATES.find((item) => item.id === id)!, 'ru');
    const types = content.chapters.flatMap((chapter) => chapter.blocks.map((block) => block.type));
    expect(types).toContain('artwork');
    expect(new Set(types).size).toBeGreaterThanOrEqual(8);
  });

  it.each(BUILT_IN_TEMPLATES.map((template) => template.id))('%s can be published as it is, with no accessibility warning', (id) => {
    const content = builtInContent(BUILT_IN_TEMPLATES.find((item) => item.id === id)!, 'kk');
    const chapters = content.chapters.map((chapter, index) => ({ ...chapter, anchor: `c${index}`, background: null }));
    expect(checkPublishable(chapters as never, content.settings)).toEqual([]);
    expect(accessibilityWarnings(chapters as never)).toEqual([]);
  });

  it('lays every template out in its own way', () => {
    const shapes = BUILT_IN_TEMPLATES.map((template) => builtInContent(template, 'ru').chapters.map((chapter) => chapter.blocks.map((block) => block.type).join()).join('|'));
    expect(new Set(shapes).size).toBe(BUILT_IN_TEMPLATES.length);
  });

  it('gives a new longread ids of its own and keeps the speakers of a dialogue', () => {
    let counter = 0;
    const make = () => `55555555-5555-4555-8555-${String(counter += 1).padStart(12, '0')}`;
    const content = builtInContent(BUILT_IN_TEMPLATES[2]!, 'ru');
    const copy = withFreshIds(content.chapters, make);
    const dialogue = copy.flatMap((chapter) => chapter.blocks).find((block) => block.type === 'dialogue')!.content as { characters: { id: string }[]; lines: { characterId: string }[] };
    expect(dialogue.characters.every((character) => character.id.startsWith('55555555'))).toBe(true);
    expect(dialogue.lines.every((line) => dialogue.characters.some((character) => character.id === line.characterId))).toBe(true);
  });

  it('finds a ready-made template only by its builtin id', () => {
    expect(findBuiltIn(builtInId(BUILT_IN_TEMPLATES[0]!))).toBe(BUILT_IN_TEMPLATES[0]);
    expect(findBuiltIn('instruction')).toBeUndefined();
    expect(findBuiltIn(FILE)).toBeUndefined();
  });
});

describe('saving a longread as a template (PR 598)', () => {
  it('keeps text blocks and turns blocks with a file or an exercise into a note', () => {
    const chapters = sanitizeChapters(source([
      { type: 'paragraph', content: text('Текст') },
      { type: 'image', content: { fileId: FILE, alt: 'Схема', caption: '', width: 100, align: 'center' } },
      { type: 'exercise', content: { questionId: FILE } },
    ]) as never, 'ru');
    expect(chapters[0]!.blocks.map((block) => block.type)).toEqual(['paragraph', 'note', 'note']);
    expect(collectFileIds(chapters).size).toBe(0);
    expect(JSON.stringify(chapters)).not.toContain(FILE);
  });

  it('turns a composite block that holds a file anywhere inside into a note', () => {
    const nested = { id: '22222222-2222-4222-8222-222222222222', type: 'image', schemaVersion: 1, content: { fileId: FILE, alt: '', caption: '', width: 100, align: 'center' } };
    const chapters = sanitizeChapters(source([{ type: 'columns', content: { columns: [{ blocks: [nested] }] } }]) as never, 'en');
    expect(chapters[0]!.blocks[0]!.type).toBe('note');
  });

  it('opens a continue button that waited for a test', () => {
    const chapters = sanitizeChapters(source([{ type: 'continue', content: { mode: 'correct', minViewSeconds: 0 } }]) as never, 'ru');
    expect(chapters[0]!.blocks[0]!.content).toMatchObject({ mode: 'free' });
  });

  it('drops grading, language versions, the cover and a custom font from the settings', () => {
    const settings = sanitizeSettings({
      readingOrder: 'sequential', requiredChapters: 1,
      grading: { mode: 'test', assessmentId: FILE }, cover: { fileId: FILE, alt: '', caption: '', width: 100, align: 'center' },
      theme: { accent: '#0B5CAD', headingFont: { kind: 'custom', fileId: FILE, name: 'Шрифт', rightsConfirmed: true }, bodyFont: { kind: 'preset', preset: 'system' } },
    });
    expect(settings.readingOrder).toBe('sequential');
    expect(settings.grading).toBeUndefined();
    expect(settings.cover).toBeUndefined();
    expect(settings.theme).toBeUndefined();
    expect(collectFileIds(settings).size).toBe(0);
  });

  it('keeps a ready-made theme', () => {
    expect(sanitizeSettings({ theme: { accent: '#0B5CAD', headingFont: { kind: 'preset', preset: 'system' }, bodyFont: { kind: 'preset', preset: 'system' } } }).theme?.accent).toBe('#0B5CAD');
  });
});

describe('reading and using a stored template (PR 598)', () => {
  it('refuses a stored template that holds a file or an invalid block', () => {
    const base = builtInContent(BUILT_IN_TEMPLATES[0]!, 'ru');
    const withFile = { ...base, chapters: [{ ...base.chapters[0]!, blocks: [{ type: 'image', schemaVersion: 1, title: null, hidden: false, content: { fileId: FILE } }] }] };
    expect(() => readTemplateContent(withFile)).toThrow();
    expect(() => readTemplateContent({ ...base, chapters: [] })).toThrow();
    expect(() => readTemplateContent({ ...base, extra: true })).toThrow();
  });

  it('gives every nested block of a new longread an id of its own', () => {
    const id = '33333333-3333-4333-8333-333333333333';
    let counter = 0;
    const make = () => `44444444-4444-4444-8444-${String(counter += 1).padStart(12, '0')}`;
    const copy = withFreshIds({ blocks: [{ id, type: 'paragraph' }, { id, type: 'x' }] }, make);
    expect(copy.blocks[0]!.id).toBe(copy.blocks[1]!.id);
    expect(copy.blocks[0]!.id).not.toBe(id);
  });
});
