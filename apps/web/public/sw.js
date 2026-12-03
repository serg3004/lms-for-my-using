/* Public shell files only. Chapter contents and media are stored separately by the signed-in reader. */
const CACHE = 'lms-shell-v2';
const READER = '/offline-reader.html';
const READER_SHELL = 'lms-offline-reader-shell';
const SHELL = ['/offline.html', '/icon-192.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key.startsWith('lms-shell-') && key !== CACHE).map((key) => caches.delete(key)))),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  if (request.mode !== 'navigate') {
    if (url.pathname.startsWith('/assets/') && !url.search) {
      // Only hashed build assets live here. Module preloads and page fetches can send different Origin headers.
      event.respondWith(caches.open(READER_SHELL).then(async (cache) => await cache.match(url.href, { ignoreVary: true }) ?? fetch(request)));
    }
    return;
  }
  event.respondWith(fetch(request).catch(async () => {
    const cache = await caches.open(READER_SHELL);
    const reader = await cache.match(READER);
    if (reader && url.pathname === READER) return reader;
    if (reader && ['/', '/learn', '/learn/materials'].includes(url.pathname)) return Response.redirect(new URL(READER, self.location.origin));
    if (reader && /^\/learn\/(?:longreads|lessons)\/[^/]+\/?$/.test(url.pathname)) {
      return Response.redirect(new URL(`${READER}?path=${encodeURIComponent(url.pathname)}`, self.location.origin));
    }
    return await caches.match('/offline.html') ?? Response.error();
  }));
});
