import { useEffect, useRef, useState } from 'react';
import type { LongreadDraft } from '../../shared/api/longreads.js';
import { createSync, refreshDraft, scheduleSave, type History, type SaveStatus, type Show, type Sync } from './draftSync.js';
import { fromDraft, toSave, type EditorDocument } from './model.js';

/** The document with its undo and redo steps. */
function useHistory(initial: LongreadDraft) {
  const [history, setHistory] = useState<History>(() => ({ past: [], present: fromDraft(initial), future: [] }));
  function change(update: (document: EditorDocument) => EditorDocument) {
    setHistory((previous) => {
      const next = { ...previous.present, ...update(previous.present) };
      if (JSON.stringify(next) === JSON.stringify(previous.present)) return previous;
      return { past: [...previous.past.slice(-79), previous.present], present: next, future: [] };
    });
  }
  function undo() { setHistory((h) => h.past.length ? { past: h.past.slice(0, -1), present: h.past.at(-1)!, future: [h.present, ...h.future] } : h); }
  function redo() { setHistory((h) => h.future.length ? { past: [...h.past, h.present], present: h.future[0]!, future: h.future.slice(1) } : h); }
  return { history, setHistory, change, undo, redo };
}

/** Serial autosave. A response assigns server ids to the exact sent snapshot, never to later edits. */
/** `target` is what the draft is saved to: the lesson id (default) or `longreadTarget(id)`. */
export function useLongreadEditor(initial: LongreadDraft, paused = false, target: string = initial.lessonId ?? '') {
  const { history, setHistory, change, undo, redo } = useHistory(initial);
  const [status, setStatus] = useState<SaveStatus>('saved');
  const [retry, setRetry] = useState(0);
  const ref = useRef<Sync | null>(null);
  const sync = ref.current ??= createSync(initial, history.present, paused);
  sync.present = history.present;
  sync.blocked = paused;
  const show: Show = { setStatus, setHistory, setRetry };
  useEffect(() => { const current = ref.current!; current.active = true; return () => { current.active = false; }; }, []);
  const dirty = JSON.stringify(history.present) !== sync.metadata.saved;

  useEffect(() => scheduleSave(ref.current!, { setStatus, setHistory, setRetry }, {
    document: history.present, paused, retry, target, source: { settings: initial.settings, longreadId: initial.longreadId },
  }), [history.present, target, initial.settings, initial.longreadId, retry, status, paused, setHistory]);

  return { document: history.present, change, undo, redo, canUndo: history.past.length > 0, canRedo: history.future.length > 0,
    revision: () => sync.metadata.revision,
    adoptRevision: (revision: number) => { sync.metadata.revision = revision; setRetry((n) => n + 1); },
    serverId: (key: string) => sync.metadata.ids.get(key),
    chapterAnchor: (key: string) => sync.metadata.chapters.find((chapter) => chapter.id === sync.metadata.ids.get(key))?.anchor,
    status, dirty, refresh: (revision: number) => refreshDraft(sync, show, target, revision), retry: () => { sync.state = 'changed'; setRetry((n) => n + 1); },
    recovery: () => JSON.stringify({ lessonId: initial.lessonId, longreadId: initial.longreadId ?? null, schemaVersion: initial.schemaVersion, ...toSave(sync.present, sync.metadata.revision, initial.settings, sync.metadata.ids) }, null, 2) };
}
