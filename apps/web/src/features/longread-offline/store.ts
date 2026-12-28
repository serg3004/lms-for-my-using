import type { LongreadReaderDocument } from '../../shared/api/longreads.js';

export const offlineReaderPath = '/offline-reader.html';
export const offlineOwnerKey = 'lms.offline-reading.owner';
export const offlineLimit = 100 * 1024 * 1024;
const databaseName = 'lms-offline-reading';
export const offlineShellCache = 'lms-offline-reader-shell';

export type ChapterCopy = {
  key: string;
  owner: string;
  path: string;
  title: string;
  locale: string;
  data: LongreadReaderDocument;
  media: Record<string, { blob: Blob; animated: boolean }>;
  bytes: number;
  missing: number;
};
export type OfflineChange = {
  key: string;
  owner: string;
  lessonId: string;
  version: number;
  chapter: string;
  headingIndex: number | null;
  scrollFraction?: number;
  language?: NonNullable<LongreadReaderDocument['language']>['requested'];
  occurredAt: number;
  complete?: true;
  copyKey: string;
};

export function offlineOwner(): string | null {
  try { return localStorage.getItem(offlineOwnerKey); } catch { return null; }
}
export const ownerUser = (owner: string | null) => owner?.split(':')[0];

export function claimOfflineOwner(userId: string): string {
  const previous = offlineOwner();
  if (previous && ownerUser(previous) === userId) return previous;
  const owner = `${userId}:${crypto.randomUUID()}`;
  localStorage.setItem(offlineOwnerKey, owner);
  return owner;
}

let connection: Promise<IDBDatabase> | undefined;
function database() {
  connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('chapters', { keyPath: 'key' });
      request.result.createObjectStore('changes', { keyPath: 'key' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).catch((error) => { connection = undefined; throw error; });
  return connection;
}

async function readAll<T>(store: 'chapters' | 'changes', owner: string): Promise<T[]> {
  const db = await database();
  return new Promise<T[]>((resolve, reject) => {
    const request = db.transaction(store).objectStore(store).getAll();
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(offlineOwner() === owner
      ? request.result.filter((row: { owner: string }) => row.owner === owner) : []);
  });
}

async function write(stores: string[], update: (transaction: IDBTransaction) => void) {
  const db = await database();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(stores, 'readwrite');
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error ?? new Error('Offline storage changed'));
    update(transaction);
  });
}

export const readCopies = (owner: string) => readAll<ChapterCopy>('chapters', owner);
export const readChanges = (owner: string) => readAll<OfflineChange>('changes', owner);

export class OfflineLimitError extends Error {}
export async function putCopy(copy: ChapterCopy) {
  let tooLarge = false;
  try {
    await write(['chapters'], (transaction) => {
      const store = transaction.objectStore('chapters');
      const request = store.getAll();
      request.onsuccess = () => {
        if (offlineOwner() !== copy.owner) return store.transaction.abort();
        const others = (request.result as ChapterCopy[]).filter((row) => row.owner === copy.owner && row.key !== copy.key);
        tooLarge = others.reduce((sum, row) => sum + row.bytes, copy.bytes) > offlineLimit;
        if (tooLarge) return store.transaction.abort();
        store.put(copy);
      };
    });
  } catch (error) {
    if (tooLarge) throw new OfflineLimitError();
    throw error;
  }
}

/** Removes every saved chapter of one longread of this account. */
export async function removeLessonCopies(owner: string, lessonId: string) {
  const keys = (await readCopies(owner)).filter((copy) => (copy.data.lessonId as string) === lessonId).map((copy) => copy.key);
  await write(['chapters'], (transaction) => {
    if (offlineOwner() === owner) keys.forEach((key) => transaction.objectStore('chapters').delete(key));
  });
}

export function removeCopies(owner: string) {
  return write(['chapters'], (transaction) => {
    if (offlineOwner() === owner) transaction.objectStore('chapters').clear();
  });
}

export function withCompletedChapter(data: LongreadReaderDocument, completedAt: string): LongreadReaderDocument {
  const completion = data.completion;
  if (!completion) return data;
  const chapters = completion.chapters.map((chapter) => chapter.anchor === data.navigation.chapter
    ? { ...chapter, completedAt, reasons: [] }
    : chapter);
  const completedCount = chapters.filter((chapter) => chapter.required && chapter.completedAt).length;
  return { ...data, completion: { ...completion, chapters, completedCount,
    completed: completedCount === completion.requiredCount,
    percentage: completion.requiredCount ? Math.round(completedCount / completion.requiredCount * 100) : 100,
  } };
}

function updateCopy(transaction: IDBTransaction, change: OfflineChange, update: (data: LongreadReaderDocument) => LongreadReaderDocument) {
  const copies = transaction.objectStore('chapters');
  const request = copies.get(change.copyKey);
  request.onsuccess = () => {
    const copy = request.result as ChapterCopy | undefined;
    if (copy?.owner === change.owner && copy.data.version === change.version) copies.put({ ...copy, data: update(copy.data) });
  };
}

export function queueChange(change: OfflineChange) {
  return write(['changes', 'chapters'], (transaction) => {
    const store = transaction.objectStore('changes');
    const request = store.get(change.key);
    request.onsuccess = () => {
      if (offlineOwner() !== change.owner) return transaction.abort();
      const old = request.result as OfflineChange | undefined;
      if (old?.owner === change.owner && (change.complete || old.occurredAt > change.occurredAt)) return;
      store.put(change);
      if (!change.complete) updateCopy(transaction, change, (data) => ({
        ...data, navigation: { ...data.navigation, headingIndex: change.headingIndex, scrollFraction: change.scrollFraction },
      }));
    };
  });
}

export function acknowledgeChange(change: OfflineChange, completedAt?: string | null) {
  return write(['changes', 'chapters'], (transaction) => {
    const store = transaction.objectStore('changes');
    const request = store.get(change.key);
    request.onsuccess = () => {
      const saved = request.result as OfflineChange | undefined;
      if (saved?.owner === change.owner && saved.occurredAt === change.occurredAt
          && saved.chapter === change.chapter && saved.headingIndex === change.headingIndex && saved.scrollFraction === change.scrollFraction) store.delete(change.key);
      if (completedAt) updateCopy(transaction, change, (data) => withCompletedChapter(data, completedAt));
    };
  });
}

// Revoke access synchronously, before clearing the database or waiting for the logout request.
export async function clearOfflineReading() {
  const owner = offlineOwner();
  if (!owner) return;
  localStorage.removeItem(offlineOwnerKey);
  window.dispatchEvent(new Event('offline-reading-cleared'));
  await write(['chapters', 'changes'], (transaction) => {
    for (const name of ['chapters', 'changes']) {
      const request = transaction.objectStore(name).openCursor();
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return;
        if (cursor.value.owner === owner) cursor.delete();
        cursor.continue();
      };
    }
  });
  if (!offlineOwner() && 'caches' in window) await caches.delete(offlineShellCache);
}
