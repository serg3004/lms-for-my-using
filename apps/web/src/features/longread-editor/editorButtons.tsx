import type { TFunction } from 'i18next';
import { editableBlock, type EditorBlock } from './model.js';

export const action = (label: string, click: () => void, disabled = false, primary = false) => <button className={`admin-btn admin-btn--${primary ? 'primary' : 'secondary'}`} type="button" disabled={disabled} onClick={click}>{label}</button>;
export const menuAction = (label: string, click: () => void, disabled = false) => <button className="ds-menu__item" role="menuitem" type="button" disabled={disabled} onClick={click}>{label}</button>;

export const blockLabel = (t: TFunction, block: EditorBlock) => block.title || (editableBlock(block) ? t(`longread.types.${block.type}`) : t('longread.unknown'));

export function focusBlock(key: string) {
  const block = document.getElementById(`lr-block-${key}`);
  (block?.querySelector<HTMLElement>('.tiptap, textarea') ?? block?.querySelector<HTMLElement>('.lr-block-label'))?.focus();
}

/** Two frames: the block is on the page only after React has drawn it. */
export const focusBlockSoon = (key: string) => requestAnimationFrame(() => requestAnimationFrame(() => focusBlock(key)));
