import type { Dispatch, SetStateAction } from 'react';

import { ApiClientError } from '../../shared/apiClient.js';
import { getLongreadDraft, saveLongreadDraft, type LongreadDraft } from '../../shared/api/longreads.js';
import { mergeDraft } from './mergeDraft.js';
import { documentValid, fromDraft, initialIds, savedIds, toSave, type EditorDocument } from './model.js';

export type History = { past: EditorDocument[]; present: EditorDocument; future: EditorDocument[] };
export type SaveStatus = 'saved' | 'changed' | 'saving' | 'error' | 'conflict' | 'invalid';

type Metadata = { revision: number; ids: Map<string, string>; chapters: LongreadDraft['chapters']; saved: string };

/** What the autosave knows between renders. */
export type Sync = {
  /** The newest document of the editor. */
  present: EditorDocument;
  /** The document the server is known to have. */
  baseline: EditorDocument;
  metadata: Metadata;
  state: SaveStatus;
  active: boolean;
  blocked: boolean;
  fetching: boolean;
};

export type Show = {
  setStatus: Dispatch<SetStateAction<SaveStatus>>;
  setHistory: Dispatch<SetStateAction<History>>;
  setRetry: Dispatch<SetStateAction<number>>;
};

export function createSync(initial: LongreadDraft, document: EditorDocument, paused: boolean): Sync {
  return {
    present: document, baseline: document, state: 'saved', active: true, blocked: paused, fetching: false,
    metadata: { revision: initial.revision, ids: initialIds(initial), chapters: initial.chapters, saved: JSON.stringify(document) },
  };
}

function mark(sync: Sync, show: Show, status: SaveStatus) {
  sync.state = status;
  show.setStatus(status);
}

/** Takes a newer server draft in, keeping the local edits; false when the two cannot be merged. */
function adoptDraft(sync: Sync, show: Show, saved: LongreadDraft) {
  const current = sync.metadata;
  if (saved.revision <= current.revision) return false;
  const remote = fromDraft(saved);
  const localKeyById = new Map([...current.ids].map(([key, id]) => [id, key]));
  const ids = new Map<string, string>();
  for (const chapter of remote.chapters) {
    for (const item of [chapter, ...chapter.blocks]) {
      const id = item.key;
      item.key = localKeyById.get(id) ?? id;
      ids.set(item.key, id);
    }
  }
  const merged = mergeDraft(sync.baseline, sync.present, remote);
  if (!merged) return false;
  sync.baseline = remote;
  sync.metadata = { revision: saved.revision, ids, chapters: saved.chapters, saved: JSON.stringify(remote) };
  sync.present = merged;
  mark(sync, show, JSON.stringify(merged) === sync.metadata.saved ? 'saved' : 'changed');
  show.setHistory({ past: [], present: merged, future: [] });
  return true;
}

/** Reads the draft again after someone else saved it. */
export async function refreshDraft(sync: Sync, show: Show, target: string, revision: number) {
  const canRefresh = () => !sync.blocked && sync.state !== 'saving' && sync.state !== 'conflict';
  if (!canRefresh() || sync.fetching || revision <= sync.metadata.revision) return;
  sync.fetching = true;
  try {
    const saved = await getLongreadDraft(target);
    if (sync.active && canRefresh() && saved.revision > sync.metadata.revision && !adoptDraft(sync, show, saved)) mark(sync, show, 'conflict');
  } catch {
    // The next poll can retry a failed read.
  } finally {
    sync.fetching = false;
  }
}

type Source = { settings: LongreadDraft['settings']; longreadId: LongreadDraft['longreadId'] };

async function failed(sync: Sync, show: Show, target: string, source: Source, error: unknown) {
  if (!sync.active) return;
  const next = error instanceof ApiClientError && error.status === 409 ? 'conflict' : 'error';
  if (next === 'conflict' && source.longreadId) {
    const latest = await getLongreadDraft(target).catch(() => null);
    if (!sync.active) return;
    if (latest && adoptDraft(sync, show, latest)) return;
  }
  mark(sync, show, next);
  show.setRetry(0);
}

function send(sync: Sync, show: Show, target: string, source: Source) {
  const sent = sync.present;
  const revision = sync.metadata.revision;
  mark(sync, show, 'saving');
  void saveLongreadDraft(target, toSave(sent, revision, source.settings, sync.metadata.ids)).then((saved) => {
    if (!sync.active) return;
    // A concurrent newer read-back must not be mistaken for the snapshot just saved.
    if (saved.revision !== revision + 1) { mark(sync, show, 'conflict'); return; }
    sync.baseline = sent;
    sync.metadata = { revision: saved.revision, ids: savedIds(sent, saved), chapters: saved.chapters, saved: JSON.stringify(sent) };
    mark(sync, show, JSON.stringify(sync.present) === sync.metadata.saved ? 'saved' : 'changed');
    show.setRetry(0);
  }).catch((error: unknown) => failed(sync, show, target, source, error));
}

type Plan = { document: EditorDocument; paused: boolean; retry: number; target: string; source: Source };

/** One step of the serial autosave: decides the status and, when there is something to save, waits a moment and sends it. */
export function scheduleSave(sync: Sync, show: Show, { document, paused, retry, target, source }: Plan) {
  if (paused || sync.state === 'conflict' || sync.state === 'saving' || (sync.state === 'error' && retry === 0)) return;
  if (JSON.stringify(document) === sync.metadata.saved) { mark(sync, show, 'saved'); return; }
  if (!documentValid(document)) { mark(sync, show, 'invalid'); return; }
  mark(sync, show, 'changed');
  const timer = window.setTimeout(() => send(sync, show, target, source), 900);
  return () => window.clearTimeout(timer);
}
