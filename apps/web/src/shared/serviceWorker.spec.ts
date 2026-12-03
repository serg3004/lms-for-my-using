// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

import headers from '../../../../infra/nginx/security-headers.conf?raw';
import nginx from '../../../../infra/nginx/nginx.conf?raw';
import offlinePage from '../../public/offline.html?raw';
import manifestText from '../../public/manifest.webmanifest?raw';
import source from '../../public/sw.js?raw';

const publicFiles = Object.keys(import.meta.glob('../../public/*', { eager: false })).map((path) => path.replace('../../public/', ''));

type Handler = (event: Record<string, unknown>) => void;
function load(fetchImpl: (request: unknown) => Promise<unknown> = () => Promise.reject(new Error('offline'))) {
  const handlers = new Map<string, Handler>();
  const stored = new Map<string, string[]>();
  const caches = {
    open: vi.fn(async (name: string) => ({
      addAll: async (paths: string[]) => { stored.set(name, paths); },
      match: async (request: string | { url: string }) => {
        const path = new URL(typeof request === 'string' ? request : request.url, 'https://lms.example.test').pathname;
        return stored.get(name)?.includes(path) ? { cached: path } : undefined;
      },
    })),
    keys: vi.fn(async () => ['lms-shell-v1', 'lms-shell-v2', 'lms-offline-reader-shell', 'other-app']),
    delete: vi.fn(async () => true),
    match: vi.fn(async (path: string) => stored.get('lms-shell-v2')?.includes(path) ? { cached: path } : undefined),
  };
  const self = { location: { origin: 'https://lms.example.test' }, addEventListener: (type: string, handler: Handler) => handlers.set(type, handler) };
  new Function('self', 'caches', 'fetch', 'Response', source)(self, caches, fetchImpl, { error: () => ({ error: true }), redirect: (url: URL) => ({ location: url.href }) });
  return { handlers, caches, stored };
}
const request = (url: string, mode = 'navigate', method = 'GET') => ({ url, mode, method });
async function respond(handlers: Map<string, Handler>, req: unknown) {
  let answer: Promise<unknown> | undefined;
  handlers.get('fetch')?.({ request: req, respondWith: (value: Promise<unknown>) => { answer = value; } });
  return answer;
}

describe('service worker', () => {
  it('caches only the notice page and an icon when installed', async () => {
    const { handlers, stored } = load();
    let done: Promise<unknown> | undefined;
    handlers.get('install')?.({ waitUntil: (value: Promise<unknown>) => { done = value; } });
    await done;
    expect(stored.get('lms-shell-v2')).toEqual(['/offline.html', '/icon-192.png']);
  });

  it('removes only its own older caches when it takes over', async () => {
    const { handlers, caches } = load();
    let done: Promise<unknown> | undefined;
    handlers.get('activate')?.({ waitUntil: (value: Promise<unknown>) => { done = value; } });
    await done;
    expect(caches.delete).toHaveBeenCalledTimes(1);
    expect(caches.delete).toHaveBeenCalledWith('lms-shell-v1');
  });

  it('leaves API requests, non-reader assets, other sites and writes to the network', async () => {
    const { handlers } = load();
    for (const req of [
      request('https://lms.example.test/api/v1/auth/me', 'cors'),
      request('https://lms.example.test/private-picture.svg', 'no-cors'),
      request('https://lms.example.test/api/v1/auth/me'),
      request('https://lms.example.test/api/v1/users', 'navigate', 'POST'),
      request('https://elsewhere.example.test/', 'navigate'),
    ]) expect(await respond(handlers, req)).toBeUndefined();
  });

  it('shows the notice page when a page load fails, and the live answer otherwise', async () => {
    const offline = load();
    // Before the notice page is cached the browser's own error page shows (a network error), never stale content.
    expect(await respond(offline.handlers, request('https://lms.example.test/mentor'))).toEqual({ error: true });
    let cached: Promise<unknown> | undefined;
    offline.handlers.get('install')?.({ waitUntil: (value: Promise<unknown>) => { cached = value; } });
    await cached;
    expect(await respond(offline.handlers, request('https://lms.example.test/mentor'))).toEqual({ cached: '/offline.html' });

    const live = load(async () => ({ live: true }));
    expect(await respond(live.handlers, request('https://lms.example.test/mentor'))).toEqual({ live: true });
  });

  it('serves the downloaded reader and its cached assets but never a stored API payload', async () => {
    const { handlers, stored } = load();
    stored.set('lms-offline-reader-shell', ['/offline-reader.html', '/assets/reader.js', '/api/v1/auth/me']);
    expect(await respond(handlers, request('https://lms.example.test/learn/longreads/one?token=private'))).toEqual({
      location: 'https://lms.example.test/offline-reader.html?path=%2Flearn%2Flongreads%2Fone',
    });
    expect(await respond(handlers, request('https://lms.example.test/offline-reader.html?chapter=first'))).toEqual({ cached: '/offline-reader.html' });
    expect(await respond(handlers, request('https://lms.example.test/assets/reader.js', 'cors'))).toEqual({ cached: '/assets/reader.js' });
    expect(await respond(handlers, request('https://lms.example.test/api/v1/auth/me', 'cors'))).toBeUndefined();
  });

  it('does not take over open pages by itself, so a session being filled in is not reloaded', () => {
    expect(source.replace(/\/\*[\s\S]*?\*\//g, '')).not.toMatch(/skipWaiting|clients\.claim/);
  });
});

describe('manifest and files for installing', () => {
  const manifest = JSON.parse(manifestText) as {
    name: string; start_url: string; scope: string; display: string; theme_color: string; icons: Array<{ src: string; sizes: string; purpose: string }>;
  };

  it('describes an installable standalone app', () => {
    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('/');
    expect(manifest.scope).toBe('/');
    expect(manifest.theme_color).toMatch(/^#[0-9a-f]{6}$/i);
    expect(manifest.icons.filter((icon) => icon.purpose === 'maskable')).toHaveLength(1);
    expect(manifest.icons.map((icon) => icon.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']));
  });

  it('points only to files that exist', () => {
    for (const icon of manifest.icons) expect(publicFiles).toContain(icon.src.replace(/^\//, ''));
    expect(publicFiles).toEqual(expect.arrayContaining(['offline.html', 'apple-touch-icon.png', 'icon-192.png', 'sw.js']));
  });

  it('has a notice page in all four languages with no script (the policy forbids inline scripts)', () => {
    const page = offlinePage;
    for (const lang of ['ru', 'en', 'kk', 'zh']) expect(page).toContain(`lang="${lang}"`);
    expect(page).not.toMatch(/<script/i);
  });

  it('is served by nginx without a long cache for the worker and the manifest, and keeps the policy', () => {
    for (const location of ['/sw.js', '/manifest.webmanifest']) {
      const block = new RegExp(`location = ${location.replace('.', '\\.')} \\{[^}]*Cache-Control "no-cache"[^}]*security-headers\\.conf`);
      expect(nginx).toMatch(block);
    }
    expect(headers).toContain("script-src 'self';");
    expect(headers).not.toContain("script-src 'self' 'unsafe-inline'");
    expect(headers).toContain('camera=(self)');
    expect(headers).toContain('microphone=(self)');
  });
});
