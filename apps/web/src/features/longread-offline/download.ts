import { canonicalVideoUrl } from '@lms/shared/longread-media';
import { getLongreadFileUrl, getOfflineLongreadFile, type LongreadReaderDocument } from '../../shared/api/longreads.js';
import { claimOfflineOwner, offlineLimit, offlineOwner, offlineReaderPath, offlineShellCache, OfflineLimitError, putCopy, readCopies, type ChapterCopy } from '../../shared/offline/readingStore.js';

type Manifest = Record<string, { file: string; imports?: string[]; dynamicImports?: string[]; css?: string[]; assets?: string[] }>;
const fileIdPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function offlineChapter(data: LongreadReaderDocument): LongreadReaderDocument {
  const anchor = data.navigation.chapter;
  if (data.preview || data.version === null || !data.navigation.allowedAnchors.includes(anchor)) throw new Error('Chapter unavailable');
  return {
    ...data,
    feedbackEnabled: false,
    chapters: data.chapters.map(({ anchor: key, title, ...chapter }) => key === anchor
      ? { anchor: key, title, ...chapter }
      : { anchor: key, title, blocks: [] }),
    navigation: { ...data.navigation, allowedAnchors: [anchor], previousAnchor: null, nextAnchor: null },
  };
}

function mediaRefs(value: unknown, refs = new Set<string>()): Set<string> {
  if (!value || typeof value !== 'object') return refs;
  const item = value as Record<string, unknown>;
  if (item.type === 'exercise' || item.type === 'attachments' || item.hidden === true) return refs;
  if (typeof item.fileId === 'string' && fileIdPattern.test(item.fileId)) refs.add(item.fileId.toLowerCase());
  if (item.type === 'video' && item.content && typeof item.content === 'object') {
    const video = item.content as { source?: string; url?: string };
    const url = video.source === 'url' && typeof video.url === 'string' && canonicalVideoUrl(video.url);
    if (url) refs.add(url);
  }
  Object.values(item).forEach((child) => mediaRefs(child, refs));
  return refs;
}

async function cacheReader(signal: AbortSignal) {
  // The manifest supplies the reader's dependency graph, including its lazy animation players.
  const response = await fetch('/offline-assets.json', { cache: 'no-cache', signal });
  if (!response.ok) throw new Error('Offline reader assets unavailable');
  const manifest = await response.json() as Manifest;
  const seen = new Set<string>(), files = new Set<string>();
  function visit(key: string) {
    if (seen.has(key)) return;
    seen.add(key);
    const entry = manifest[key];
    if (!entry) throw new Error('Offline reader asset missing');
    [entry.file, ...entry.css ?? [], ...entry.assets ?? []].forEach((name) => files.add('/' + name));
    [...entry.imports ?? [], ...entry.dynamicImports ?? []].forEach(visit);
  }
  visit('offline-reader.html');
  files.delete(offlineReaderPath);
  const cache = await caches.open(offlineShellCache);
  const missing = (await Promise.all([...files].map(async (url) => await cache.match(url) ? null : url))).filter((url) => url !== null);
  await cache.addAll(missing.map((url) => new Request(url, { signal, cache: 'reload' })));
  const page = await fetch(offlineReaderPath, { cache: 'no-cache', signal });
  if (!page.ok || !page.headers.get('content-type')?.includes('text/html')) throw new Error('Offline reader unavailable');
  await cache.put(offlineReaderPath, page);
  await Promise.all((await cache.keys()).filter((entry) => {
    const path = new URL(entry.url).pathname;
    return path !== offlineReaderPath && !files.has(path);
  }).map((entry) => cache.delete(entry)));
}

async function mediaBlob(response: Response, limit: number, type: string | null) {
  if (!response.ok || !response.body) throw new Error('Media unavailable');
  const reader = response.body.getReader();
  if (Number(response.headers.get('content-length')) > limit) {
    await reader.cancel();
    throw new OfflineLimitError();
  }
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) throw new OfflineLimitError();
      parts.push(new Uint8Array(value));
    }
  } finally { await reader.cancel().catch(() => undefined); }
  return new Blob(parts, { type: type ?? response.headers.get('content-type') ?? '' });
}

export function chapterCopyKey(lessonId: string, anchor: string, language?: string) {
  return JSON.stringify([lessonId, anchor, language ?? '']);
}

export async function downloadChapter({ original, userId, title, locale, path, signal }: {
  original: LongreadReaderDocument; userId: string; title: string; locale: string; path: string; signal: AbortSignal;
}) {
  const data = offlineChapter(original);
  const owner = claimOfflineOwner(userId);
  const key = chapterCopyKey(data.lessonId, data.navigation.chapter, data.language?.requested);
  const others = (await readCopies(owner)).filter((row) => row.key !== key);
  const allowance = offlineLimit - others.reduce((sum, row) => sum + row.bytes, 0);
  let bytes = new Blob([JSON.stringify(data)]).size, missing = 0;
  if (bytes > allowance) throw new OfflineLimitError();
  const media: ChapterCopy['media'] = {};
  for (const ref of mediaRefs([data.settings, data.chapters])) {
    if (offlineOwner() !== owner) throw new Error('Offline account changed');
    if (bytes >= allowance) { missing++; continue; }
    try {
      const info = fileIdPattern.test(ref) ? await getLongreadFileUrl(data.lessonId, ref, data.version, signal) : null;
      if (info && (!/^(image\/|audio\/|video\/|font\/|application\/json$)/.test(info.mimeType))) continue;
      if (info && info.sizeBytes > allowance - bytes) { missing++; continue; }
      const network = AbortSignal.any([signal, AbortSignal.timeout(60_000)]);
      const response = await fetch(info?.url ?? ref, { credentials: 'omit', cache: 'no-store', signal: network }).catch(() => null);
      if (!response?.ok && info && data.version !== null) {
        await response?.body?.cancel();
        const { blob } = await getOfflineLongreadFile(data.lessonId, ref, {
          version: data.version, chapter: data.navigation.chapter, language: data.language?.requested,
        }, AbortSignal.any([signal, AbortSignal.timeout(60_000)]));
        if (blob.size > allowance - bytes) throw new OfflineLimitError();
        media[ref] = { blob, animated: info.animated === true };
        bytes += blob.size;
        continue;
      }
      if (!response) throw new Error('Media unavailable');
      const type = info?.mimeType ?? response.headers.get('content-type');
      if (!info && !type?.startsWith('video/')) { await response.body?.cancel(); missing++; continue; }
      const blob = await mediaBlob(response, allowance - bytes, type);
      media[ref] = { blob, animated: info?.animated === true };
      bytes += blob.size;
    } catch {
      signal.throwIfAborted();
      missing++;
    }
  }
  if (offlineOwner() !== owner) throw new Error('Offline account changed');
  await cacheReader(signal);
  signal.throwIfAborted();
  const copy = { key, owner, path, title, locale, data, media, bytes, missing };
  await putCopy(copy);
  return copy;
}
