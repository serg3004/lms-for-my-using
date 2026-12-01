// @vitest-environment jsdom
import '../../i18n/index.js';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LongreadMark } from '@lms/shared/longread-progress';
import type { ReaderChapter } from '../../shared/api/longreads.js';
import { notesDocument, useReaderMarks } from './marks.js';
import { ReaderMarksContext, MarkableBlock, ReaderMarksPanel, ReaderSearch } from './ReaderTools.js';
import { documentBlocks, searchLongread } from './search.js';

const api = vi.hoisted(() => ({ list: vi.fn(), save: vi.fn(), remove: vi.fn() }));
vi.mock('../../shared/api/longreads.js', () => ({ listLongreadMarks: api.list, saveLongreadMark: api.save, deleteLongreadMark: api.remove }));

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const para = (n: number, text: string, extra: Record<string, unknown> = {}) => ({ id: id(n), type: 'paragraph', schemaVersion: 1, hidden: false, content: { runs: [{ text }] }, ...extra });
const chapters = (): ReaderChapter[] => [
  { title: 'Введение', anchor: 'intro', blocks: [para(1, 'Защитные очки носят всегда'), para(2, 'Перчатки'), { id: id(3), type: 'continue', schemaVersion: 1, hidden: false, content: {} }] },
  { title: 'Закрытая глава', anchor: 'closed', blocks: [] },
  { title: 'Секции', anchor: 'nested', blocks: [
    { id: id(10), type: 'section', schemaVersion: 1, hidden: false, content: { blocks: [para(11, 'Тайный Ёжик в секции')] } },
    { id: id(12), type: 'columns', schemaVersion: 1, hidden: false, content: { count: 2, columns: [{ id: id(13), blocks: [para(14, 'Левая колонка')] }, { id: id(15), blocks: [para(16, 'Правая колонка')] }] } },
    para(17, 'Скрытый абзац', { hidden: true }),
    { id: id(18), type: 'list', schemaVersion: 1, hidden: false, content: { ordered: false, items: [{ level: 1, runs: [{ text: 'Пункт списка' }] }] } },
    { id: id(19), type: 'image', schemaVersion: 1, hidden: false, content: { fileId: id(99), alt: 'Схема станка', caption: '', width: 100, align: 'center' } },
  ] },
] as unknown as ReaderChapter[];

describe('search through what the reader has received (PR 593)', () => {
  it('finds text in open chapters, nested blocks, lists and picture descriptions, ignoring case and ё', () => {
    expect(searchLongread(chapters(), 'ОЧКИ')[0]).toMatchObject({ blockId: id(1), chapter: 'intro', match: 'очки' });
    expect(searchLongread(chapters(), 'ежик').map((hit) => hit.blockId)).toEqual([id(11)]);
    expect(searchLongread(chapters(), 'колонка').map((hit) => hit.blockId)).toEqual([id(14), id(16)]);
    expect(searchLongread(chapters(), 'списка')[0]?.blockId).toBe(id(18));
    expect(searchLongread(chapters(), 'станка')[0]?.blockId).toBe(id(19));
  });
  it('does not find text of a chapter that is still closed, a hidden block or a block behind a closed «Continue»', () => {
    // The server sends a closed chapter with no blocks and cuts the blocks after a closed «Continue»; whatever never arrived cannot be found.
    const received = chapters(); (received[0] as { blocks: unknown[] }).blocks = received[0]!.blocks.slice(0, 1);
    expect(searchLongread(received, 'перчатки')).toEqual([]);
    expect(searchLongread(received, 'закрытая')).toEqual([]);
    expect(searchLongread(chapters(), 'скрытый')).toEqual([]);
  });
  it('needs two characters and lists blocks in reading order without containers', () => {
    expect(searchLongread(chapters(), 'о')).toEqual([]);
    expect(documentBlocks(chapters()).map((block) => block.blockId)).toEqual([id(1), id(2), id(11), id(14), id(16), id(18), id(19)]);
  });
});

describe('notes file', () => {
  it('lists only marked passages, chapter by chapter, with the note', () => {
    const marks = new Map<string, LongreadMark>([
      [id(1), { blockId: id(1), bookmarked: true, color: 'green', note: 'Проверить на практике', updatedAt: '' }],
      [id(14), { blockId: id(14), bookmarked: false, color: null, note: 'Вторая', updatedAt: '' }],
    ]);
    const text = notesDocument('Охрана труда', documentBlocks(chapters()), marks, { bookmark: 'Закладка', color: { green: 'Зелёный' } });
    expect(text).toBe('# Охрана труда\n\n## Введение\n\n> Защитные очки носят всегда\n\n_Закладка · Зелёный_\n\nПроверить на практике\n\n## Секции\n\n> Левая колонка\n\nВторая\n');
  });
});

let root: Root, container: HTMLDivElement;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  api.list.mockReset().mockResolvedValue([]); api.save.mockReset(); api.remove.mockReset().mockResolvedValue(undefined);
  Element.prototype.scrollIntoView = vi.fn();
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); });

function Harness({ children, enabled = true }: { children: (state: ReturnType<typeof useReaderMarks>) => React.ReactNode; enabled?: boolean }) {
  const state = useReaderMarks('longread:abc', enabled);
  return <ReaderMarksContext.Provider value={state}>{children(state)}</ReaderMarksContext.Provider>;
}
const click = async (node: Element | null | undefined) => { await act(async () => (node as HTMLElement).click()); };
const type = async (node: HTMLInputElement | HTMLTextAreaElement, value: string) => {
  const proto = node instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(node, value); node.dispatchEvent(new Event('input', { bubbles: true })); });
};

describe('marks in the reader', () => {
  it('bookmarks a block at once, saves it and takes it back when the server refuses', async () => {
    api.save.mockResolvedValueOnce({ mark: { blockId: id(1), bookmarked: true, color: null, note: null, updatedAt: '' } });
    await act(async () => root.render(<Harness>{() => <MarkableBlock blockId={id(1)}><p>Текст</p></MarkableBlock>}</Harness>));
    const star = () => container.querySelector<HTMLButtonElement>('.lr-mark-btn')!;
    expect(star().getAttribute('aria-pressed')).toBe('false');
    await click(star());
    expect(api.save).toHaveBeenCalledWith('longread:abc', id(1), { bookmarked: true });
    expect(star().getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('.lr-mark')?.hasAttribute('data-marked')).toBe(true);
    api.save.mockRejectedValueOnce(new Error('x'));
    await click(star());
    expect(star().getAttribute('aria-pressed')).toBe('true');
  });
  it('highlights with a colour and keeps a private note that can be removed', async () => {
    api.list.mockResolvedValue([{ blockId: id(1), bookmarked: false, color: 'yellow', note: 'Моя мысль', updatedAt: '' }]);
    api.save.mockResolvedValue({ mark: null });
    await act(async () => root.render(<Harness>{() => <MarkableBlock blockId={id(1)}><p>Текст</p></MarkableBlock>}</Harness>));
    expect(container.querySelector('.lr-mark')?.getAttribute('data-mark-color')).toBe('yellow');
    expect(container.querySelector('.lr-mark-note')?.textContent).toContain('Моя мысль');
    await click(container.querySelector('[aria-label="Заметка и выделение"]'));
    const area = container.querySelector<HTMLTextAreaElement>('textarea')!;
    expect(area.value).toBe('Моя мысль');
    await type(area, 'Новая мысль');
    await click(Array.from(container.querySelectorAll('button')).find((node) => node.textContent === 'Сохранить заметку'));
    expect(api.save).toHaveBeenCalledWith('longread:abc', id(1), { note: 'Новая мысль' });
    await click(container.querySelector('.lr-mark-swatch[data-color="blue"]'));
    expect(api.save).toHaveBeenCalledWith('longread:abc', id(1), { color: 'blue' });
    await act(async () => { container.querySelector('.lr-mark')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    expect(container.querySelector('textarea')).toBeNull();
  });
  it('shows no marks without the reader (preview) and sends nothing', async () => {
    await act(async () => root.render(<ReaderMarksContext.Provider value={null}><MarkableBlock blockId={id(1)}><p>Текст</p></MarkableBlock></ReaderMarksContext.Provider>));
    expect(container.querySelector('.lr-mark')).toBeNull();
    expect(container.textContent).toBe('Текст');
    await act(async () => root.render(<Harness enabled={false}>{() => null}</Harness>));
    expect(api.list).not.toHaveBeenCalled();
  });
  it('searches, jumps to a hit, and lists the marks with an export', async () => {
    const go = vi.fn();
    api.list.mockResolvedValue([{ blockId: id(1), bookmarked: true, color: null, note: null, updatedAt: '' }, { blockId: id(77), bookmarked: false, color: null, note: 'Потерянная', updatedAt: '' }]);
    await act(async () => root.render(<Harness>{(state) => <><ReaderSearch chapters={chapters()} onGo={go} /><ReaderMarksPanel chapters={chapters()} title="Т" state={state} onGo={go} /></>}</Harness>));
    await type(container.querySelector<HTMLInputElement>('input[type=search]')!, 'перчатки');
    await click(container.querySelector('.lr-search .lr-search-hit'));
    expect(go).toHaveBeenCalledWith('intro', id(2));
    await type(container.querySelector<HTMLInputElement>('input[type=search]')!, 'нет такого');
    expect(container.querySelector('.lr-search')?.textContent).toContain('Ничего не найдено');
    const panel = container.querySelector('.lr-marks-panel')!;
    expect(panel.textContent).toContain('Защитные очки');
    expect(panel.textContent).toContain('Раздел ещё закрыт или блок удалён');
    await click(panel.querySelector('.lr-search-hit'));
    expect(go).toHaveBeenLastCalledWith('intro', id(1));
    await click(panel.querySelector('[aria-label^="Убрать отметки"]'));
    expect(api.remove).toHaveBeenCalledWith('longread:abc', id(1));
    expect(Array.from(panel.querySelectorAll('button')).some((node) => node.textContent === 'Выгрузить заметки в файл')).toBe(true);
  });
});
