// @vitest-environment jsdom
import '../../i18n/index.js';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GlossaryProvider, Terms } from '../../shared/terms.js';

let root: Root, container: HTMLDivElement;
beforeEach(() => { Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true }); container = document.createElement('div'); document.body.append(container); root = createRoot(container); });
afterEach(async () => { await act(async () => root.unmount()); container.remove(); });
const words = () => [...container.querySelectorAll('.lg-term')].map((node) => node.textContent);
const render = async (text: string, entries = [{ term: 'инструктаж, инструктажа', definition: 'Объяснение правил перед работой.' }, { term: '安全', definition: 'safety' }, { term: 'пустой', definition: ' ' }]) => {
  await act(async () => root.render(<GlossaryProvider entries={entries}><p><Terms text={text} /></p></GlossaryProvider>));
};

describe('glossary', () => {
  it('finds whole words in any of the listed forms and explains them on press', async () => {
    await render('Инструктаж проведён. После инструктажа, не инструктажный пустой лист. 生产安全规定');
    expect(words()).toEqual(['Инструктаж', 'инструктажа', '安全']);
    expect(container.querySelector('p')!.textContent).toContain('не инструктажный пустой лист');
    await act(async () => { container.querySelector('.lg-term')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
    expect(container.querySelector('.lg-card')!.textContent).toContain('Объяснение правил перед работой.');
    await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); });
    expect(container.querySelector('.lg-card')).toBeNull();
  });

  it('leaves the text untouched without finished terms', async () => {
    await render('Обычный текст', []);
    expect(container.querySelector('p')!.innerHTML).toBe('Обычный текст');
  });
});
