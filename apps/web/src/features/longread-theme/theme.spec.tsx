// @vitest-environment jsdom
import '../../i18n/index.js';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { accentReadable, chapterBackgroundReadable } from '@lms/shared/longread-theme';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { documentValid, editableBlock } from '../longread-editor/model.js';
import { presetFontFiles } from './presetFonts.js';
import { ACCENT_SWATCHES, BACKGROUND_SWATCHES, ChapterBackground, ThemePanel } from './ThemePanel.js';
import { THEME_PRESETS } from './presets.js';
import { readBackground, readTheme, safeFontUrl, themeProps } from './model.js';
import { TEMPLATE_IDS, buildTemplate, type TemplateTexts } from './templates.js';

const saveDefault = vi.fn(async (theme: unknown) => ({ theme }));
vi.mock('../../shared/api/longreads.js', () => ({
  getLongreadFileUrl: vi.fn(), getLongreadFile: vi.fn(async () => ({ id: 'x', fileName: 'Brand.woff2', mimeType: 'font/woff2', sizeBytes: 10, scanStatus: 'available' })),
  createLongreadFiles: vi.fn(), longreadPath: (id: string) => `/longreads/${id}`, saveDefaultLongreadTheme: (theme: unknown) => saveDefault(theme),
}));
const id = '00000000-0000-4000-8000-000000000001';
let root: Root, container: HTMLDivElement;
beforeEach(() => { Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true }); saveDefault.mockClear(); container = document.createElement('div'); document.body.append(container); root = createRoot(container); });
afterEach(async () => { await act(async () => root.unmount()); container.remove(); });
const type = async (input: HTMLInputElement, value: string) => { await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true })); }); };
const hex = (label: string) => container.querySelector<HTMLInputElement>(`input[aria-label*="${label}"][aria-label*="#RRGGBB"]`)!;

describe('PR 557 theme data', () => {
  it('turns a valid theme into variables and ignores an invalid one', () => {
    // A missing or broken theme never falls back to the colour of the LMS appearance: the longread default is used.
    for (const broken of [undefined, { accent: 'red' }, { css: 'x' }]) expect(themeProps(broken).style['--lr-accent-light']).toBe('#4F46E5');
    const props = themeProps({ accent: '#1565C0', headingFont: { kind: 'preset', preset: 'serif' }, bodyFont: { kind: 'custom', fileId: id, name: 'Own', rightsConfirmed: true } })!;
    expect(props.className).toBe('lr-themed lr-accent');
    expect(props.style['--lr-accent-light']).toBe('#1565C0'); expect(props.style['--lr-accent-dark']).toMatch(/^#[0-9A-F]{6}$/);
    expect(props.style['--lr-body']).toMatch(/^"lr-font-body"/); expect(props.style['--lr-heading']).toMatch(/serif/);
    expect(themeProps({}).className).toBe('lr-themed lr-accent'); expect(readTheme(null)).toBeNull();
  });
  it('accepts a background only when the page text stays readable, and a font address only when it is a plain HTTPS address', () => {
    expect(readBackground('#FFF4E0')).toBe('#FFF4E0'); expect(readBackground('#1B2A41')).toBeNull(); expect(readBackground('red')).toBeNull();
    expect(safeFontUrl('https://files.example.com/a?sig=1')).not.toBeNull();
    for (const bad of ['http://x.com/a', 'https://x.com/a")}body{display:none', "https://x.com/a'b", 'https://x.com/a b', 'javascript:alert(1)']) expect(safeFontUrl(bad)).toBeNull();
  });
  it('offers only readable quick colours', () => {
    for (const color of ACCENT_SWATCHES) expect(accentReadable(color)).toBe(true);
    for (const color of BACKGROUND_SWATCHES) expect(chapterBackgroundReadable(color)).toBe(true);
  });
});

describe('PR 557 block templates', () => {
  const texts: TemplateTexts = { name: 'Name', placeholder: 'Text', item: (n) => `Item ${n}`, itemTitle: (n) => `Section ${n}`, visualText: (key, n) => `${key} ${n}` };
  it('has 15 templates and every one builds valid, editable blocks with their own keys', () => {
    expect(TEMPLATE_IDS).toHaveLength(15);
    const keys = new Set<string>();
    for (const template of TEMPLATE_IDS) {
      const blocks = buildTemplate(template, texts);
      expect(blocks.length).toBeGreaterThan(0); expect(blocks.length).toBeLessThanOrEqual(5);
      for (const block of blocks) { expect(editableBlock(block)).toBe(true); expect(keys.has(block.key)).toBe(false); keys.add(block.key); }
      expect(documentValid({ chapters: [{ key: 'c', title: 'T', hidden: false, blocks }] })).toBe(true);
    }
  });
  it('fills the columns, tabs and answers with a first block and builds a fresh copy each time', () => {
    const [, columns] = buildTemplate('twoColumns', texts); const content = columns!.content as { columns: { blocks: unknown[] }[] };
    expect(content.columns.every((column) => column.blocks.length === 1)).toBe(true);
    expect(buildTemplate('faq', texts)[1]!.content).not.toBe(buildTemplate('faq', texts)[1]!.content);
  });
});

describe('PR 557 theme panel', () => {
  const open = async (props: Partial<Parameters<typeof ThemePanel>[0]> = {}) => {
    const onChange = vi.fn();
    await act(async () => root.render(<ThemePanel lessonId="longread:1" theme={undefined} canSetDefault={false} onChange={onChange} {...props} />));
    return onChange;
  };
  it('has ready-made themes with readable accents; one click sets the accent and fonts of the longread only', async () => {
    for (const preset of THEME_PRESETS) expect(accentReadable(preset.accent)).toBe(true);
    const onChange = await open();
    const warm = [...document.querySelectorAll('button')].find((button) => button.textContent === 'Тёплая')!;
    await act(async () => warm.click());
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ accent: '#8D4B00', headingFont: { kind: 'preset', preset: 'serif' }, bodyFont: { kind: 'preset', preset: 'serif' } }));
  });
  it('gives a whole style in one click: the layout, the shipped fonts and the colours', async () => {
    const onChange = await open();
    await act(async () => [...document.querySelectorAll('button')].find((button) => button.textContent === 'Яркая')!.click());
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ layout: 'magazine', headingFont: { kind: 'preset', preset: 'montserrat' }, bodyFont: { kind: 'preset', preset: 'rubik' }, pageBackground: '#FFF8EE' }));
    for (const preset of ['montserrat', 'rubik', 'lora', 'literata', 'merriweather', 'manrope', 'inter', 'nunito'] as const) expect(presetFontFiles(preset)).toHaveLength(4);
    expect(presetFontFiles('serif')).toHaveLength(0);
  });
  it('applies a readable accent and refuses one that is too light, with a message', async () => {
    const onChange = await open();
    await type(hex('Акцентный цвет'), '#FFEB3B');
    expect(onChange).not.toHaveBeenCalled(); expect(container.querySelector('[role=alert]')?.textContent).toContain('#FFEB3B');
    await type(hex('Акцентный цвет'), '#1565C0');
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ accent: '#1565C0' })); expect(container.querySelector('[role=alert]')).toBeNull();
  });
  it('asks to confirm the right to a custom font before the file can be chosen', async () => {
    await open();
    const select = [...container.querySelectorAll('select')].find((item) => item.querySelector('option[value=custom]'))!;
    await act(async () => { select.value = 'custom'; select.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(container.querySelector('input[type=file]')).toBeNull(); expect(container.textContent).toContain('Сначала подтвердите право на шрифт');
    const rights = container.querySelector<HTMLInputElement>('.lr-theme__custom input[type=checkbox]')!;
    await act(async () => { rights.click(); });
    expect(container.querySelector<HTMLInputElement>('input[type=file]')?.accept).toBe('.woff2,.woff');
  });
  it('shows «make default» only to an administrator and saves presets only', async () => {
    await open(); expect(container.textContent).not.toContain('Сделать темой по умолчанию');
    await open({ canSetDefault: true, theme: { accent: '#1565C0', headingFont: { kind: 'custom', fileId: id, name: 'Own', rightsConfirmed: true }, bodyFont: { kind: 'preset', preset: 'serif' } } });
    const button = [...container.querySelectorAll('button')].find((item) => item.textContent === 'Сделать темой по умолчанию')!;
    await act(async () => { button.click(); });
    expect(saveDefault).toHaveBeenCalledWith({ accent: '#1565C0', headingFont: { kind: 'preset', preset: 'system' }, bodyFont: { kind: 'preset', preset: 'serif' } });
    expect(container.textContent).toContain('без своего шрифта');
  });
  it('resets to the plain look and keeps the sample themed', async () => {
    const onChange = await open({ theme: { accent: '#1565C0', headingFont: { kind: 'preset', preset: 'serif' }, bodyFont: { kind: 'preset', preset: 'system' } } });
    expect(container.querySelector('.lr-theme__sample')?.className).toContain('lr-accent');
    const reset = [...container.querySelectorAll('button')].find((item) => item.textContent === 'Сбросить оформление')!;
    await act(async () => { reset.click(); }); expect(onChange).toHaveBeenCalledWith(undefined);
  });
  it('refuses a dark chapter background and clears it', async () => {
    const onChange = vi.fn();
    await act(async () => root.render(<ChapterBackground value="#FFF4E0" onChange={onChange} />));
    await type(hex('Фон главы'), '#1B2A41'); expect(onChange).not.toHaveBeenCalled(); expect(container.querySelector('[role=alert]')).not.toBeNull();
    await type(hex('Фон главы'), '#E3F2FD'); expect(onChange).toHaveBeenCalledWith('#E3F2FD');
    const clear = container.querySelector<HTMLButtonElement>('.color-field button.admin-btn--sm')!;
    await act(async () => { clear.click(); }); expect(onChange).toHaveBeenLastCalledWith(null);
  });
});
