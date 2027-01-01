import { checkOfflinePlaces, saveReadingPosition } from '../api/longreads.js';
import { ApiClientError } from '../apiClient.js';
import { acknowledgeChange, offlineOwner, ownerUser, readChanges, readCopies, removeLessonCopies } from './readingStore.js';

const CHECK_BATCH = 200;

/**
 * Plan 28.19: a saved copy lives only as long as the right to read it. Once online, the server says which longreads are
 * closed to the person now, and those copies go. A failed request removes nothing.
 */
async function dropRevokedCopies(owner: string): Promise<void> {
  const places = [...new Set((await readCopies(owner)).map((copy) => copy.data.lessonId as string))];
  for (let start = 0; start < places.length && offlineOwner() === owner; start += CHECK_BATCH) {
    const { unavailable } = await checkOfflinePlaces(places.slice(start, start + CHECK_BATCH));
    for (const place of unavailable) await removeLessonCopies(owner, place);
  }
}

let active: { owner: string; request: Promise<boolean> } | undefined;

export function syncOfflineProgress(userId: string): Promise<boolean> {
  const owner = offlineOwner();
  if (!owner || ownerUser(owner) !== userId || !navigator.onLine) return Promise.resolve(true);
  if (active?.owner === owner) return active.request;
  const request = (async () => {
    let accepted = true;
    for (const change of (await readChanges(owner)).sort((a, b) => a.occurredAt - b.occurredAt)) {
      if (offlineOwner() !== owner) break;
      let completedAt: string | null | undefined;
      try {
        const result = await saveReadingPosition(change.lessonId, {
          version: change.version, chapter: change.chapter, headingIndex: change.headingIndex,
          language: change.language, scrollFraction: change.scrollFraction, mode: 'navigate',
          offline: { userId, occurredAt: change.occurredAt, complete: change.complete },
        });
        if (change.complete) completedAt = result.completion?.chapters.find((chapter) => chapter.anchor === change.chapter)?.completedAt;
      } catch (error) {
        if (!(error instanceof ApiClientError) || ![400, 404, 409, 422].includes(error.status)) return false;
        // A changed version, revoked access or invalid completion cannot be replayed.
        accepted = false;
      }
      await acknowledgeChange(change, completedAt);
    }
    await dropRevokedCopies(owner).catch(() => undefined);
    return accepted;
  })().catch(() => false).finally(() => { if (active?.request === request) active = undefined; });
  active = { owner, request };
  return request;
}
