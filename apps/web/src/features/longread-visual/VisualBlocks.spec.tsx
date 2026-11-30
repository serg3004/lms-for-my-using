// @vitest-environment jsdom
import '../../i18n/index.js';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newBlock, documentValid, blockTypes } from '../longread-editor/model.js';
import { VisualBlock } from './VisualBlocks.js';
import { isVisualType, moved, newVisualContent, parseVisualBlock, percent, visualContentValid, VISUAL_BLOCK_TYPES } from './model.js';

vi.mock('../../shared/api/longreads.js', () => ({ getLongreadFileUrl: vi.fn(), getLongreadFile: vi.fn() }));
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
let root: Root, container: HTMLDivElement;
beforeEach(() => { Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true }); container = document.createElement('div'); document.body.append(container); root = createRoot(container); });
afterEach(async () => { await act(async () => root.unmount()); container.remove(); });
const render = async (type: Parameters<typeof VisualBlock>[0]['type'], content: unknown) => { await act(async () => root.render(<VisualBlock type={type} content={content} />)); };
const click = async (element: Element | null) => { await act(async () => { (element as HTMLElement).click(); }); };

describe('PR 556 block data', () => {
  it('offers the six new blocks and starts each of them valid, so autosave is not blocked', () => {
    for (const type of VISUAL_BLOCK_TYPES) {
      expect(blockTypes).toContain(type); expect(isVisualType(type)).toBe(true);
      const block = newBlock(type); expect(visualContentValid(type, block.content)).toBe(true);
      expect(documentValid({ chapters: [{ key: 'c', title: 'T', hidden: false, blocks: [block] }] })).toBe(true);
    }
    expect(isVisualType('paragraph')).toBe(false);
  });
  it('does not let an invalid block be saved or drawn', async () => {
    const bad = { orientation: 'vertical', events: [] };
    expect(visualContentValid('timeline', bad)).toBe(false);
    expect(documentValid({ chapters: [{ key: 'c', title: 'T', hidden: false, blocks: [{ ...newBlock('timeline'), content: bad }] }] })).toBe(false);
    await render('timeline', bad); expect(container.textContent).not.toContain('undefined'); expect(container.querySelector('ol')).toBeNull();
  });
  it('moves list items and clamps percentages', () => {
    expect(moved([1, 2, 3], 0, 1)).toEqual([2, 1, 3]); expect(moved([1, 2, 3], 0, -1)).toEqual([1, 2, 3]);
    expect(percent(140)).toBe(100); expect(percent(-3)).toBe(0); expect(percent(12.34)).toBe(12.3);
  });
  it('normalises stored content with the shared defaults', () => {
    expect(parseVisualBlock('flashcards', { cards: [{ id: id(1), front: 'a', back: 'b' }] })?.perRow).toBe(3);
    expect(newVisualContent('dialogue')).toMatchObject({ stepByStep: true });
  });
});

describe('PR 556 reader blocks', () => {
  it('shows a mark text on click and by a button in the list, with no hover needed', async () => {
    await render('markedimage', { fileId: null, markers: [{ id: id(1), x: 20, y: 30, label: 'Pump', text: '<p>Check the seal</p>', color: '#112233', icon: 'warning' }] });
    const panel = container.querySelector('[role=region]') as HTMLElement; expect(panel.hidden).toBe(true);
    await click(container.querySelector('ul button')); expect(panel.hidden).toBe(false); expect(panel.textContent).toContain('Pump'); expect(panel.textContent).toContain('Check the seal');
    await click(container.querySelector('ul button')); expect(panel.hidden).toBe(true);
  });
  it('flips flash cards by button and announces the side', async () => {
    await render('flashcards', { perRow: 2, cards: [{ id: id(1), front: 'Question', back: 'Answer' }, { id: id(2), front: 'Q2', back: 'A2' }] });
    const cards = [...container.querySelectorAll<HTMLButtonElement>('button.lv-card')]; expect(cards).toHaveLength(2); expect(cards[0]!.textContent).toContain('Question');
    await click(cards[0]!); expect(cards[0]!.getAttribute('aria-pressed')).toBe('true'); expect(cards[0]!.textContent).toContain('Answer'); expect(cards[1]!.textContent).toContain('Q2');
  });
  it('reveals a dialogue line by line and can start over', async () => {
    const characters = [{ id: id(1), name: 'Anna', color: '#112233' }, { id: id(2), name: 'Ben', color: '#445566' }];
    await render('dialogue', { stepByStep: true, characters, lines: [{ id: id(3), characterId: id(1), text: 'First' }, { id: id(4), characterId: id(2), text: 'Second' }] });
    expect(container.querySelectorAll('li')).toHaveLength(1);
    await click(container.querySelector('.lv-acts button')); expect(container.querySelectorAll('li')).toHaveLength(2); expect(container.textContent).toContain('Second');
    await click(container.querySelector('.lv-acts button')); expect(container.querySelectorAll('li')).toHaveLength(1);
  });
  it('shows a timeline in order and a link preview as a safe new-tab link', async () => {
    await render('timeline', { orientation: 'horizontal', events: [{ id: id(1), label: '2023', title: 'Start', text: '' }, { id: id(2), label: '2024', title: 'Launch', text: '' }] });
    expect([...container.querySelectorAll('li')].map((item) => item.textContent)).toEqual(['2023Start', '2024Launch']); expect(container.querySelector('ol')?.getAttribute('tabindex')).toBe('0');
    await render('linkpreview', { url: 'https://example.com/a', title: 'Page', description: 'About', siteName: 'Example', imageUrl: 'https://example.com/i.png' });
    const link = container.querySelector('a')!; expect(link.getAttribute('href')).toBe('https://example.com/a'); expect(link.getAttribute('target')).toBe('_blank'); expect(link.getAttribute('rel')).toContain('noopener');
    expect(container.querySelector('img')?.getAttribute('referrerpolicy')).toBe('no-referrer');
  });
  it('draws text on an image as real text and refuses an unsafe link', async () => {
    await render('imagetext', { fileId: null, title: 'Safety', body: '<p>Wear a helmet</p>', items: ['Gloves', 'Boots'], position: 'bottom', textColor: 'dark', shade: 30, height: 'large' });
    expect(container.querySelector('h3')?.textContent).toBe('Safety'); expect([...container.querySelectorAll('li')].map((item) => item.textContent)).toEqual(['Gloves', 'Boots']);
    await render('linkpreview', { url: 'javascript:alert(1)', title: 'x' }); expect(container.querySelector('a')).toBeNull(); expect(container.textContent).not.toBe('');
  });
});
