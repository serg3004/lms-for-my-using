import { useRef, type KeyboardEvent, type RefObject, type TouchEvent } from 'react';
import type { LongreadReaderDocument } from '../../shared/api/longreads.js';

const controls = 'button, a, input, select, textarea, iframe, video, audio, details, pre, table, [role], [tabindex]:not([data-chapter-title]), [contenteditable]';

/** Moving between chapters: the buttons, and with slides on also the arrow keys on the title and a swipe. */
export function useChapterTurning({ data, busy, slides, title, focusAfterMove, onNavigate }: {
  data: LongreadReaderDocument; busy: boolean; slides: boolean;
  title: RefObject<HTMLHeadingElement | null>; focusAfterMove: RefObject<boolean>;
  onNavigate: (chapter: string, headingIndex?: number | null) => Promise<void> | void;
}) {
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const rtl = data.settings.direction === 'rtl';
  const { previousAnchor: previous, nextAnchor: next } = data.navigation;

  async function navigate(anchor: string, index?: number | null) {
    if (busy || !data.navigation.allowedAnchors.includes(anchor)) return;
    focusAfterMove.current = true; await onNavigate(anchor, index);
  }
  function turn(forward: boolean) {
    const anchor = forward ? next : previous;
    if (anchor) void navigate(anchor);
  }
  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    const modified = event.altKey || event.ctrlKey || event.metaKey || event.shiftKey;
    if (!slides || event.target !== title.current || modified || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
    event.preventDefault();
    turn((event.key === 'ArrowRight') !== rtl);
  }
  function onTouchStart(event: TouchEvent<HTMLElement>) {
    touchStart.current = null;
    if (!slides || event.touches.length !== 1 || !(event.target instanceof Element)) return;
    const control = event.target.closest(controls);
    if (control && event.currentTarget.contains(control)) return;
    const touch = event.touches[0]!;
    touchStart.current = { x: touch.clientX, y: touch.clientY };
  }
  function onTouchEnd(event: TouchEvent<HTMLElement>) {
    const start = touchStart.current;
    touchStart.current = null;
    if (!start || event.touches.length || event.changedTouches.length !== 1 || window.getSelection()?.toString()) return;
    const touch = event.changedTouches[0]!;
    const x = touch.clientX - start.x;
    if (Math.abs(x) >= 64 && Math.abs(x) > Math.abs(touch.clientY - start.y) * 2) turn((x < 0) !== rtl);
  }
  return { navigate, turn, gestures: { onKeyDown, onTouchStart, onTouchEnd, onTouchCancel: () => { touchStart.current = null; } } };
}

export type ChapterTurning = ReturnType<typeof useChapterTurning>;
