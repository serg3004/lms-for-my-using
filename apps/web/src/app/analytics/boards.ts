import type { Board, Dashboards, PanelSize } from '../../shared/api/analytics.js';

/** Stage 28.6: the layout of a dashboard: which cards, in what order, how wide, which are hidden. */
export const PANELS = ['kpi', 'dyn', 'status', 'dep', 'over', 'score', 'heat', 'rank', 'types'] as const;
export type PanelId = (typeof PANELS)[number];
export const SIZES: readonly PanelSize[] = ['s', 'm', 'l'];
export const MAIN_BOARD = 'main';
const DEFAULT_SIZE: Record<PanelId, PanelSize> = { kpi: 'l', dyn: 'm', status: 'm', dep: 'm', over: 'm', score: 'm', heat: 'm', rank: 'm', types: 'm' };

const defaultBoard = (id: string = MAIN_BOARD, name = ''): Board => ({ id, name, order: [...PANELS], sizes: { ...DEFAULT_SIZE }, hidden: [] });

/** Every known card once, in the saved order and then the new ones. */
export function panelOrder(board: Board): PanelId[] {
  const known = board.order.filter((id): id is PanelId => (PANELS as readonly string[]).includes(id));
  return [...new Set([...known, ...PANELS])];
}

export const sizeOf = (board: Board, id: PanelId): PanelSize => board.sizes[id] ?? DEFAULT_SIZE[id];

/** The dashboards as the screen shows them: the main one is always there and first. */
export function withMain(value: Dashboards): Dashboards {
  const main = value.boards.find((board) => board.id === MAIN_BOARD) ?? defaultBoard();
  const boards = [main, ...value.boards.filter((board) => board.id !== MAIN_BOARD)];
  return { activeId: boards.some((board) => board.id === value.activeId) ? value.activeId : MAIN_BOARD, boards };
}

export const activeBoard = (value: Dashboards): Board => value.boards.find((board) => board.id === value.activeId) ?? value.boards[0] ?? defaultBoard();

export const replaceBoard = (value: Dashboards, board: Board): Dashboards => ({ ...value, boards: value.boards.map((item) => (item.id === board.id ? board : item)) });

export const addBoard = (value: Dashboards, id: string, name: string): Dashboards => {
  const main = value.boards.find((board) => board.id === MAIN_BOARD) ?? defaultBoard();
  return { activeId: id, boards: [...value.boards, { ...main, id, name, order: [...main.order], sizes: { ...main.sizes }, hidden: [...main.hidden] }] };
};

export const removeBoard = (value: Dashboards, id: string): Dashboards => ({ activeId: MAIN_BOARD, boards: value.boards.filter((board) => board.id !== id || id === MAIN_BOARD) });

/** Puts `moved` where `target` is (drag and drop and the arrows share it). */
export function movePanel(board: Board, moved: PanelId, target: PanelId): Board {
  const order = panelOrder(board);
  const from = order.indexOf(moved);
  const to = order.indexOf(target);
  if (from < 0 || to < 0 || from === to) return board;
  order.splice(to, 0, ...order.splice(from, 1));
  return { ...board, order };
}

export function stepPanel(board: Board, id: PanelId, step: -1 | 1): Board {
  const order = panelOrder(board);
  const target = order[order.indexOf(id) + step];
  return target ? movePanel(board, id, target) : board;
}

export const resizePanel = (board: Board, id: PanelId, size: PanelSize): Board => ({ ...board, sizes: { ...board.sizes, [id]: size } });

export const togglePanel = (board: Board, id: PanelId): Board => ({ ...board, hidden: board.hidden.includes(id) ? board.hidden.filter((item) => item !== id) : [...board.hidden, id] });

export const resetBoard = (board: Board): Board => ({ ...defaultBoard(board.id, board.name) });
