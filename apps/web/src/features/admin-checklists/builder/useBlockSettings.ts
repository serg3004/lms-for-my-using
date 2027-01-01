import { useCallback, useRef, useState, type CSSProperties } from 'react';
import { resolveBlockStyle, type Appearance, type BlockKind } from '@lms/shared/checklist-appearance';
import { appearanceCss } from '../../../shared/AppearanceBlock.js';
import { sameTarget, useNarrowScreen, type BlockScope, type BlockTarget } from '../ChecklistBlockSettings.js';

/** The «Settings» window of a block and the author's look of the blocks of the editor. */
export function useBlockSettings(appearance: Appearance | null) {
  // PR 431: the block whose window is open (none: the window does not exist and the sheet uses the full width).
  const [target, setTarget] = useState<BlockTarget | null>(null);
  // PR 441: the last chosen scope is kept while the sheet is open; "only this block" until a choice is made.
  const [scope, setScope] = useState<BlockScope>('own');
  const trigger = useRef<HTMLElement | null>(null);
  const narrowScreen = useNarrowScreen();
  const open = (next: BlockTarget, button: HTMLElement) => { trigger.current = button; setTarget(next); };
  const close = useCallback(() => { setTarget(null); trigger.current?.focus(); }, []);
  /** The author's look of a block of the editor, with a selection frame (separate from the look) on the block being set. */
  function look(kind: BlockKind, id: string | null, options: { keepPadding?: boolean } = {}): CSSProperties {
    const css = appearanceCss(resolveBlockStyle(appearance, kind, id));
    if (options.keepPadding) delete css.padding;
    return sameTarget(target, { kind, id, name: '' }) ? { ...css, outline: '3px solid var(--color-primary, #1D4ED8)', outlineOffset: 2 } : css;
  }
  const isOpen = (kind: BlockKind, id: string | null) => sameTarget(target, { kind, id, name: '' });
  return { target, scope, setScope, narrowScreen, open, close, look, isOpen };
}
