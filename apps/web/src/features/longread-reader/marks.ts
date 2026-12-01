import { useCallback, useEffect, useRef, useState } from 'react';
import type { LongreadMark, LongreadMarkInput } from '@lms/shared/longread-progress';
import { deleteLongreadMark, listLongreadMarks, saveLongreadMark } from '../../shared/api/longreads.js';
import { excerpt, type TextBlock } from './search.js';

export type MarksState = {
  marks: Map<string, LongreadMark>; failed: boolean;
  save: (blockId: string, patch: LongreadMarkInput) => Promise<void>;
  remove: (blockId: string) => Promise<void>;
};

/** The reader's own marks of one place. A change shows at once and is taken back when the server refuses it. */
export function useReaderMarks(place: string, enabled: boolean): MarksState {
  const [marks, setMarks] = useState<Map<string, LongreadMark>>(new Map());
  const [failed, setFailed] = useState(false);
  const current = useRef(marks); current.current = marks;
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    setMarks(new Map()); setFailed(false);
    void listLongreadMarks(place, controller.signal).then((list) => { if (!controller.signal.aborted) setMarks(new Map(list.map((mark) => [mark.blockId, mark]))); })
      .catch(() => undefined); // A list that cannot be read shows no marks; the warning is for a change that was not saved.
    return () => controller.abort();
  }, [place, enabled]);
  const apply = useCallback((blockId: string, next: LongreadMark | null) => setMarks((previous) => { const copy = new Map(previous); if (next) copy.set(blockId, next); else copy.delete(blockId); return copy; }), []);
  const save = useCallback(async (blockId: string, patch: LongreadMarkInput) => {
    const before = current.current.get(blockId) ?? null;
    const guess = { blockId, bookmarked: patch.bookmarked ?? before?.bookmarked ?? false, color: patch.color === undefined ? before?.color ?? null : patch.color, note: patch.note === undefined ? before?.note ?? null : patch.note?.trim() || null, updatedAt: new Date().toISOString() };
    apply(blockId, guess.bookmarked || guess.color || guess.note ? guess : null);
    try { const { mark } = await saveLongreadMark(place, blockId, patch); apply(blockId, mark); setFailed(false); }
    catch { apply(blockId, before); setFailed(true); }
  }, [place, apply]);
  const remove = useCallback(async (blockId: string) => {
    const before = current.current.get(blockId) ?? null;
    apply(blockId, null);
    try { await deleteLongreadMark(place, blockId); setFailed(false); } catch { apply(blockId, before); setFailed(true); }
  }, [place, apply]);
  return { marks, failed, save, remove };
}

/** The reader's notes as a plain Markdown file: chapter by chapter, each marked passage with its note. Only what the person wrote and marked. */
export function notesDocument(title: string, blocks: TextBlock[], marks: Map<string, LongreadMark>, labels: { bookmark: string; color: Record<string, string> }): string {
  const lines: string[] = [`# ${title}`, ''];
  let chapter = '';
  for (const block of blocks) {
    const mark = marks.get(block.blockId);
    if (!mark) continue;
    if (block.chapter !== chapter) { chapter = block.chapter; lines.push(`## ${block.chapterTitle}`, ''); }
    const flags = [mark.bookmarked ? labels.bookmark : '', mark.color ? labels.color[mark.color] ?? '' : ''].filter(Boolean);
    lines.push(`> ${excerpt(block.text, 400).replace(/\n/g, ' ')}`, '');
    if (flags.length) lines.push(`_${flags.join(' · ')}_`, '');
    if (mark.note) lines.push(mark.note, '');
  }
  return `${lines.join('\n').trimEnd()}\n`;
}
