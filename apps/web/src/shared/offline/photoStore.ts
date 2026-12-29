/** Photos waiting to be sent: too big for localStorage, so IndexedDB; without it (private window, old browser) — memory. */
const DB = 'lms-checklist-outbox';
const STORE = 'photos';
const memory = new Map<string, File>();

function open() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => { request.result.createObjectStore(STORE); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = work(db.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

export async function keepPhoto(key: string, file: File) {
  memory.set(key, file);
  if (typeof indexedDB !== 'undefined') await run('readwrite', (store) => store.put(file, key)).catch(() => undefined);
}

export async function readPhoto(key: string): Promise<File | null> {
  const held = memory.get(key);
  if (held) return held;
  if (typeof indexedDB === 'undefined') return null;
  return (await run<File | undefined>('readonly', (store) => store.get(key)).catch(() => undefined)) ?? null;
}

export async function dropPhoto(key: string) {
  memory.delete(key);
  if (typeof indexedDB !== 'undefined') await run('readwrite', (store) => store.delete(key)).catch(() => undefined);
}
