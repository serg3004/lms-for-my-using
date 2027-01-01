import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { LongreadReaderDocument } from '../../shared/api/longreads.js';
import { headingId } from './model.js';

type Chapter = LongreadReaderDocument['chapters'][number] | undefined;
type Navigation = LongreadReaderDocument['navigation'];

/** Switching slides on or off changes the layout above the chapter title: the title stays where it was on the screen. */
export function useKeepTitleInPlace(title: RefObject<HTMLHeadingElement | null>, slides: boolean) {
  const offset = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (offset.current === null) return;
    const top = title.current?.getBoundingClientRect().top;
    if (top !== undefined && top !== offset.current) window.scrollBy(0, top - offset.current);
    offset.current = null;
  }, [slides, title]);
  return () => { offset.current = title.current?.getBoundingClientRect().top ?? null; };
}

/** A new chapter fades in, unless the person asked the computer for less motion. */
export function useChapterFade(article: RefObject<HTMLElement | null>, chapterKey: string, fade: boolean) {
  const previous = useRef(chapterKey);
  useEffect(() => {
    const moved = previous.current !== chapterKey;
    previous.current = chapterKey;
    if (!moved || !fade || !article.current?.animate) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (reduced.matches) return;
    const animation = article.current.animate([{ opacity: .4 }, { opacity: 1 }], { duration: 180, easing: 'ease-out' });
    const cancel = () => animation.cancel();
    reduced.addEventListener('change', cancel);
    return () => { cancel(); reduced.removeEventListener('change', cancel); };
  }, [article, chapterKey, fade]);
}

/** Scrolls to the heading or the place the address or the saved progress points at. */
export function useRestorePosition({ chapter, navigation, scrollToChapter, article, title, focusAfterMove }: {
  chapter: Chapter; navigation: Navigation; scrollToChapter: boolean;
  article: RefObject<HTMLElement | null>; title: RefObject<HTMLHeadingElement | null>; focusAfterMove: RefObject<boolean>;
}) {
  const lastRestore = useRef('');
  useEffect(() => {
    if (!chapter) return;
    const index = navigation.headingIndex;
    const fraction = navigation.scrollFraction;
    if (index === null && fraction === undefined && !scrollToChapter && !focusAfterMove.current) return;
    const key = `${chapter.anchor}:${index}:${fraction}`;
    if (!focusAfterMove.current && lastRestore.current === key) return;
    lastRestore.current = key;
    const frame = requestAnimationFrame(() => {
      const target = index !== null ? document.getElementById(headingId(chapter.anchor, index)) : title.current;
      if (fraction !== undefined && article.current && !focusAfterMove.current) {
        const rect = article.current.getBoundingClientRect();
        window.scrollTo(0, window.scrollY + rect.top + fraction * rect.height - 80);
      } else target?.scrollIntoView({ block: 'start' });
      if (focusAfterMove.current) target?.focus({ preventScroll: true });
      focusAfterMove.current = false;
    });
    return () => cancelAnimationFrame(frame);
  }, [chapter, navigation.headingIndex, navigation.scrollFraction, scrollToChapter, article, title, focusAfterMove]);
}

/** Tells which heading is being read, once it has stayed on the screen for a moment. */
export function useHeadingBookmark({ chapter, navigation, article, onBookmark }: {
  chapter: Chapter; navigation: Navigation; article: RefObject<HTMLElement | null>; onBookmark?: (chapter: string, index: number) => void;
}) {
  useEffect(() => {
    if (navigation.scrollFraction !== undefined || !chapter || !onBookmark || !article.current || typeof IntersectionObserver === 'undefined') return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let ready = false;
    const frame = requestAnimationFrame(() => { ready = true; });
    const observer = new IntersectionObserver((entries) => {
      if (!ready) return;
      const visible = entries.filter((entry) => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      const index = Number(visible?.target.getAttribute('data-reader-heading'));
      if (!visible || !Number.isInteger(index)) return;
      clearTimeout(timer); timer = setTimeout(() => onBookmark(chapter.anchor, index), 600);
    }, { rootMargin: '-80px 0px -45% 0px' });
    article.current.querySelectorAll('[data-reader-heading]').forEach((element) => observer.observe(element));
    return () => { observer.disconnect(); cancelAnimationFrame(frame); clearTimeout(timer); };
  }, [chapter, navigation.headingIndex, navigation.scrollFraction, onBookmark, article]);
}

/** Reports how far the chapter has been read while the person scrolls. */
export function useScrollPosition(article: RefObject<HTMLElement | null>, chapterKey: string, onScrollPosition?: (fraction: number) => void) {
  useEffect(() => {
    if (!onScrollPosition || !article.current) return;
    const node = article.current;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Ignore the initial restoration, then persist the last viewport location on page hide as well.
    let ready = false, moved = false;
    let frame = requestAnimationFrame(() => { frame = requestAnimationFrame(() => { ready = true; }); });
    const save = () => {
      if (!moved) return;
      moved = false;
      const rect = node.getBoundingClientRect();
      if (rect.height > 0) onScrollPosition(Math.round(Math.max(0, Math.min(1, (80 - rect.top) / rect.height)) * 10_000) / 10_000);
    };
    const scroll = () => {
      if (!ready) return;
      moved = true;
      clearTimeout(timer);
      timer = setTimeout(save, 250);
    };
    window.addEventListener('scroll', scroll, { passive: true });
    window.addEventListener('pagehide', save);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      window.removeEventListener('scroll', scroll);
      window.removeEventListener('pagehide', save);
    };
  }, [article, chapterKey, onScrollPosition]);
}

/** PR 593: scrolls to a block found by search or by «My marks» once its chapter is shown, and marks it for a moment. */
export function useJumpToBlock(article: RefObject<HTMLElement | null>, chapter: Chapter) {
  const [jump, setJump] = useState<{ id: string; n: number } | null>(null);
  useEffect(() => {
    if (!jump || !chapter) return;
    const frame = requestAnimationFrame(() => {
      const element = article.current?.querySelector<HTMLElement>(`[data-lr-block="${CSS.escape(jump.id)}"]`);
      if (!element) return;
      setJump(null);
      element.scrollIntoView({ block: 'center' });
      element.tabIndex = -1; element.focus({ preventScroll: true });
      element.classList.add('lr-found'); setTimeout(() => element.classList.remove('lr-found'), 3000);
    });
    return () => cancelAnimationFrame(frame);
  }, [jump, chapter, article]);
  return (blockId: string) => setJump({ id: blockId, n: Date.now() });
}
