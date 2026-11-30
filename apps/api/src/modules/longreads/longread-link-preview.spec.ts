import { jest } from '@jest/globals';
import { fetchLinkPreview, isPublicAddress, parsePreview, type PageFetcher } from './longread-link-preview.js';
import { validateBlockContent } from './longread-blocks.js';
import { checkLongreadFiles } from './longread-file-references.js';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const html = (head: string) => `<!doctype html><html><head>${head}</head><body>x</body></html>`;

describe('PR 556 link preview (SSRF protection)', () => {
  it.each(['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '::1', '::', 'fc00::1', 'fd12::1', 'fe80::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '2001:db8::1', 'not-an-ip'])('refuses %s', (address) => expect(isPublicAddress(address)).toBe(false));
  it.each(['8.8.8.8', '93.184.216.34', '172.32.0.1', '2606:4700:4700::1111'])('accepts %s', (address) => expect(isPublicAddress(address)).toBe(true));

  it('rejects non-HTTPS addresses, credentials, ports and IP literals before any request', async () => {
    const fetchPage = jest.fn();
    for (const bad of ['http://example.com', 'https://u:p@example.com', 'https://example.com:8443', 'https://127.0.0.1', 'https://[::1]/', 'https://localhost/', 'ftp://example.com', 'javascript:alert(1)']) {
      await expect(fetchLinkPreview(bad, { resolve: async () => ['93.184.216.34'], fetchPage })).rejects.toThrow();
    }
    expect(fetchPage).not.toHaveBeenCalled();
  });
  it('refuses a host that resolves to an internal address, even when only one answer is internal', async () => {
    const fetchPage = jest.fn();
    await expect(fetchLinkPreview('https://rebind.example.com', { resolve: async () => ['10.0.0.5'], fetchPage })).rejects.toThrow('public HTTPS');
    await expect(fetchLinkPreview('https://rebind.example.com', { resolve: async () => ['93.184.216.34', '169.254.169.254'], fetchPage })).rejects.toThrow('public HTTPS');
    expect(fetchPage).not.toHaveBeenCalled();
  });
  it('connects to the address it checked and re-checks every redirect', async () => {
    const calls: string[] = [];
    const fetchPage: PageFetcher = async (url, address) => {
      calls.push(`${url.hostname}@${address}`);
      return url.hostname === 'a.example.com' ? { status: 302, location: 'https://b.example.com/x', contentType: '', body: '' } : { status: 200, contentType: 'text/html', body: html('<title>Hello</title>') };
    };
    const resolve = async (host: string) => [host === 'a.example.com' ? '93.184.216.34' : '8.8.8.8'];
    await expect(fetchLinkPreview('https://a.example.com', { resolve, fetchPage })).resolves.toMatchObject({ url: 'https://b.example.com/x', title: 'Hello' });
    expect(calls).toEqual(['a.example.com@93.184.216.34', 'b.example.com@8.8.8.8']);
    const toInternal: PageFetcher = async () => ({ status: 302, location: 'https://internal.example.com/', contentType: '', body: '' });
    await expect(fetchLinkPreview('https://a.example.com', { resolve: async (host) => [host === 'internal.example.com' ? '10.0.0.1' : '8.8.8.8'], fetchPage: toInternal })).rejects.toThrow('public HTTPS');
    await expect(fetchLinkPreview('https://a.example.com', { resolve: async () => ['8.8.8.8'], fetchPage: async () => ({ status: 302, location: 'http://plain.example.com', contentType: '', body: '' }) })).rejects.toThrow('public HTTPS');
    await expect(fetchLinkPreview('https://a.example.com', { resolve: async () => ['8.8.8.8'], fetchPage: async () => ({ status: 302, location: 'https://a.example.com/loop', contentType: '', body: '' }) })).rejects.toThrow('too many');
  });
  it('turns page markup into plain text and one https picture address', () => {
    const preview = parsePreview(html(`<title>Fallback</title>
      <meta property="og:title" content="A &amp; B &lt;script&gt;alert(1)&lt;/script&gt;">
      <meta property="og:description" content="Line one
        <b>bold</b> &#x41;">
      <meta property="og:site_name" content="Site">
      <meta property="og:image" content="/img/cover.png">`), 'https://example.com/post');
    expect(preview).toEqual({ url: 'https://example.com/post', title: 'A & B <script>alert(1)</script>', description: 'Line one bold A', siteName: 'Site', imageUrl: 'https://example.com/img/cover.png' });
    expect(parsePreview(html('<meta property="og:image" content="http://example.com/a.png"><meta property="og:image" content="javascript:alert(1)">'), 'https://example.com').imageUrl).toBeNull();
    expect(parsePreview(html('<meta property="og:image" content="https://127.0.0.1/a.png">'), 'https://example.com').imageUrl).toBeNull();
    expect(parsePreview(html('<title>  Only   title </title>'), 'https://example.com')).toMatchObject({ title: 'Only title', description: '' });
  });
  it('rejects pages that are not readable', async () => {
    const resolve = async () => ['8.8.8.8'];
    await expect(fetchLinkPreview('https://example.com', { resolve, fetchPage: async () => ({ status: 404, contentType: 'text/html', body: 'x' }) })).rejects.toThrow('could not be read');
    await expect(fetchLinkPreview('https://example.com', { resolve, fetchPage: async () => ({ status: 200, contentType: 'application/pdf', body: '' }) })).rejects.toThrow('could not be read');
    await expect(fetchLinkPreview('https://example.com', { resolve, fetchPage: async () => { throw new Error('boom'); } })).rejects.toThrow('could not be reached');
  });
});

describe('PR 556 block registry', () => {
  it('stores the six new blocks as strict data and keeps them out of containers', () => {
    expect(validateBlockContent('timeline', { orientation: 'horizontal', events: [{ id: uuid(1), label: '2024', title: 'Start' }] })).toMatchObject({ ok: true, known: true });
    expect(validateBlockContent('flashcards', { cards: [{ id: uuid(2), front: 'a', back: 'b' }] })).toMatchObject({ ok: true, known: true, content: { perRow: 3 } });
    expect(validateBlockContent('markedimage', { fileId: null, markers: [{ id: uuid(3), x: 5, y: 5, label: 'Pump' }] })).toMatchObject({ ok: true, known: true });
    expect(validateBlockContent('imagetext', { fileId: null, title: 'Title', items: ['one'] })).toMatchObject({ ok: true, known: true });
    expect(validateBlockContent('linkpreview', { url: 'https://example.com/a#b', title: 'T' })).toMatchObject({ ok: true, content: { url: 'https://example.com/a' } });
    expect(validateBlockContent('dialogue', { characters: [{ id: uuid(4), name: 'Anna' }], lines: [{ id: uuid(5), characterId: uuid(4), text: 'Hi' }] })).toMatchObject({ ok: true, known: true });
    expect(validateBlockContent('linkpreview', { url: 'http://example.com' }).ok).toBe(false);
    expect(validateBlockContent('linkpreview', { url: 'https://127.0.0.1/' }).ok).toBe(false);
    expect(validateBlockContent('dialogue', { characters: [{ id: uuid(4), name: 'Anna' }], lines: [{ id: uuid(5), characterId: uuid(9), text: 'Hi' }] }).ok).toBe(false);
    expect(validateBlockContent('timeline', { events: [{ id: uuid(1), label: 'x', title: 'y', html: '<b>' }] }).ok).toBe(false);
    const nested = validateBlockContent('tabs', { items: [{ id: uuid(6), title: 'Tab', blocks: [{ id: uuid(7), type: 'timeline', content: { events: [{ id: uuid(8), label: 'x', title: 'y' }] } }] }] });
    expect(nested.ok).toBe(false);
  });
  it('treats images of the new blocks as files of the longread and a link preview without an address as unfinished', async () => {
    const find = jest.fn().mockResolvedValue([{ id: uuid(20), mimeType: 'image/png', scanStatus: 'available', objectKey: 'k', status: 'active' }]);
    const db = { courseMaterial: { findMany: find, updateMany: jest.fn() } } as never;
    await expect(checkLongreadFiles(db, 'doc', { blocks: [{ type: 'markedimage', content: { fileId: uuid(20) } }, { type: 'imagetext', content: { fileId: uuid(20) } }] }, true)).resolves.toEqual([]);
    expect(find).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ id: { in: [uuid(20)] } }) }));
    await expect(checkLongreadFiles(db, 'doc', { blocks: [{ type: 'imagetext', content: { fileId: null } }] }, true)).resolves.toHaveLength(1);
    await expect(checkLongreadFiles(db, 'doc', { blocks: [{ type: 'linkpreview', content: { url: null } }] }, true)).resolves.toHaveLength(1);
  });
});
