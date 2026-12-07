// @vitest-environment jsdom
import '../../i18n/index.js';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { LongreadReaderDocument, ReaderBlock } from '../../shared/api/longreads.js';
import { LongreadReader } from './LongreadReader.js';
import { chapterContents, chapterHash, readHash, safeBlock } from './model.js';

const heading = (level: number, text: string, excludeFromToc = false): ReaderBlock => ({ type: 'heading', schemaVersion: 1, content: { level, runs: [{ text }], excludeFromToc } });
const document: LongreadReaderDocument = { lessonId: 'lesson', version: 1, schemaVersion: 1, preview: false,
  settings: { readingOrder: 'free', requiredChapters: 1, tableOfContents: 'expanded', direction: 'rtl', allowCopy: false },
  chapters: [{ title: 'الفصل 1', anchor: 'stable', blocks: [heading(2, 'Visible H2'), heading(3, 'Nested H3'), heading(2, 'Hidden TOC H2', true), heading(3, 'Orphan H3'),
    { type: 'paragraph', schemaVersion: 1, content: { runs: [{ text: 'Русский Қазақша 中文 العربية 123', bold: true }, { text: 'https://example.test/123', href: 'https://example.test/123' }] } },
    { type: 'code', schemaVersion: 1, content: { language: 'html', code: '<script>window.attack = true</script>' } },
  ] }], navigation: { chapter: 'stable', headingIndex: null, allowedAnchors: ['stable'], previousAnchor: null, nextAnchor: null },
};
describe('safe longread reader and contents', () => {
  it('keeps H2/H3 hierarchy while omitting only the requested contents entry', () => {
    expect(chapterContents(document.chapters[0]!)).toMatchObject([{ label: 'Visible H2', children: [{ label: 'Nested H3' }] }, { label: 'Orphan H3', children: [] }]);
    const html = renderToStaticMarkup(<LongreadReader data={document} onNavigate={() => {}} />);
    const root = globalThis.document.createElement('div'); root.innerHTML = html;
    expect(root.querySelector('nav[aria-label="Оглавление"] ul ul a')?.textContent).toBe('Nested H3');
    expect(root.querySelector('nav[aria-label="Оглавление"]')?.textContent).not.toContain('Hidden TOC H2');
    expect(root.querySelector('article')?.textContent).toContain('Hidden TOC H2');
  });
  it('keeps chapter navigation with the heading contents off and preserves RTL/keyboard access', () => {
    const html = renderToStaticMarkup(<LongreadReader data={{ ...document, settings: { ...document.settings, tableOfContents: 'off' } }} onNavigate={() => {}} />);
    const root = globalThis.document.createElement('div'); root.innerHTML = html;
    expect(root.querySelector('nav[aria-label="Оглавление"]')).toBeNull();
    expect(root.querySelector('[dir="rtl"]')).not.toBeNull();
    expect(root.querySelector('nav[aria-label="Главы"] [aria-current=step]')?.textContent).toContain('Текущая');
    expect(root.querySelector('pre[tabindex="0"]')?.textContent).toContain('<script>');
    expect(root.querySelector('script')).toBeNull(); expect(root.textContent).not.toContain('Копировать код');
    expect(root.querySelector('a[href="https://example.test/123"] bdi')).not.toBeNull();
  });
  it('PR 557: applies a valid theme and chapter background in the reader and ignores broken ones', () => {
    const themed = { ...document, settings: { ...document.settings, theme: { accent: '#1565C0', headingFont: { kind: 'preset' as const, preset: 'serif' as const }, bodyFont: { kind: 'preset' as const, preset: 'system' as const } } },
      chapters: [{ ...document.chapters[0]!, background: '#FFF4E0' }] };
    const root = globalThis.document.createElement('div'); root.innerHTML = renderToStaticMarkup(<LongreadReader data={themed} onNavigate={() => {}} />);
    const section = root.querySelector<HTMLElement>('section.longread-reader')!;
    expect(section.className).toContain('lr-themed'); expect(section.className).toContain('lr-accent');
    expect(section.style.getPropertyValue('--lr-accent-light')).toBe('#1565C0'); expect(section.style.getPropertyValue('--lr-heading')).toMatch(/serif/);
    expect(root.querySelector<HTMLElement>('article .lr-bg')?.style.getPropertyValue('--lr-bg')).toBe('#FFF4E0');
    const broken = { ...themed, settings: { ...themed.settings, theme: { accent: '#FFEB3B' } }, chapters: [{ ...themed.chapters[0]!, background: 'url(javascript:1)' }] };
    root.innerHTML = renderToStaticMarkup(<LongreadReader data={broken as never} onNavigate={() => {}} />);
    // A broken accent is dropped, and the longread keeps its own default colour, not the LMS one.
    expect(root.querySelector<HTMLElement>('section.longread-reader')!.style.getPropertyValue('--lr-accent-light')).toBe('#4F46E5'); expect(root.querySelector('.lr-bg')).toBeNull();
    expect(root.querySelector('style')).toBeNull();
  });
  it.each(['javascript:alert(1)', 'data:text/html,hi', 'vbscript:bad'])('refuses a dangerous run URL: %s', (href) => {
    expect(safeBlock({ type: 'paragraph', schemaVersion: 1, content: { runs: [{ text: 'label', href }] } })).toBeNull();
  });
  it('accepts only the colours and sizes the formatting window produces (PR 430)', () => {
    expect(safeBlock({ type: 'paragraph', schemaVersion: 1, content: { runs: [{ text: 'x', color: '#B91C1C', size: 20, uppercase: true }] } })).not.toBeNull();
    expect(safeBlock({ type: 'paragraph', schemaVersion: 1, content: { runs: [{ text: 'x', color: 'url(javascript:1)' }] } })).toBeNull();
    expect(safeBlock({ type: 'paragraph', schemaVersion: 1, content: { runs: [{ text: 'x', size: 99 }] } })).toBeNull();
  });
  it('treats unknown/future versions and malformed content as unsupported data', () => {
    expect(safeBlock({ type: 'future_widget', schemaVersion: 9, content: { html: '<iframe>' } })).toBeNull();
    expect(safeBlock({ ...heading(2, 'Future'), schemaVersion: 2 })).toBeNull();
    expect(safeBlock({ type: 'quote', schemaVersion: 1, content: { runs: [], caption: { unsafe: true } } })).toBeNull();
    expect(safeBlock({ type: 'list', schemaVersion: 1, content: { ordered: false, items: [{ level: 3, runs: [] }] } })).toBeNull();
  });
  it('uses stable chapter anchors and bounded heading indices in URLs', () => {
    expect(readHash(chapterHash('ch-stable', 2))).toEqual({ chapter: 'ch-stable', headingIndex: 2 });
    expect(readHash('#chapter=ch-stable&heading=NaN')).toEqual({ chapter: 'ch-stable' });
  });
  it('renders the stored alignment of text blocks and ignores an unknown value (PR 439)', () => {
    const aligned: LongreadReaderDocument = { ...document, chapters: [{ ...document.chapters[0]!, blocks: [
      { type: 'paragraph', schemaVersion: 1, content: { runs: [{ text: 'Центр' }], align: 'center' } },
      { type: 'heading', schemaVersion: 1, content: { level: 2, runs: [{ text: 'Право' }], align: 'right' } },
      { type: 'list', schemaVersion: 1, content: { ordered: false, align: 'justify', items: [{ level: 1, runs: [{ text: 'пункт' }] }] } },
      { type: 'paragraph', schemaVersion: 1, content: { runs: [{ text: 'Старый' }] } },
      { type: 'paragraph', schemaVersion: 1, content: { runs: [{ text: 'Чужой' }], align: 'center; color:red' } },
    ] }] };
    const root = globalThis.document.createElement('div'); root.innerHTML = renderToStaticMarkup(<LongreadReader data={aligned} onNavigate={() => {}} />);
    const style = (text: string) => [...root.querySelectorAll<HTMLElement>('p,h3,div')].find((element) => element.textContent === text && element.style.textAlign)?.style.textAlign;
    expect(style('Центр')).toBe('center'); expect(style('Право')).toBe('right'); expect(style('пункт')).toBe('justify');
    expect([...root.querySelectorAll<HTMLElement>('p')].find((element) => element.textContent === 'Старый')?.style.textAlign).toBe('');
    expect(root.textContent).not.toContain('Чужой');
  });
});
