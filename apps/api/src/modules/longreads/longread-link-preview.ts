import { BadRequestException, BadGatewayException } from '@nestjs/common';
import { lookup as dnsLookup } from 'node:dns';
import { request } from 'node:https';
import { isIP } from 'node:net';
import { canonicalHttpsUrl, type LongreadLinkPreview } from '@lms/shared/longread-visual';

/**
 * PR 556: the server reads the title, description and picture address of an author-supplied page.
 * Because the server (not a browser) makes the request, every step is guarded against reaching internal
 * addresses (SSRF): HTTPS only, no credentials or custom port, the host is resolved here, every resolved
 * address must be public, the connection is pinned to the checked address (no second lookup), redirects are
 * followed by hand (at most 3) and each one is checked again, the answer is size- and time-limited,
 * and only plain text and one https picture address are kept (no HTML is stored).
 */
export const PREVIEW_TIMEOUT_MS = 5_000;
export const PREVIEW_MAX_BYTES = 512 * 1024;
export const PREVIEW_MAX_REDIRECTS = 3;

/** True for loopback, private, link-local, shared (CGNAT), multicast, reserved and documentation addresses, in IPv4 or IPv6 form. */
export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) {
    const [a, b, c] = address.split('.').map(Number) as [number, number, number, number];
    if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && (b === 168 || (b === 0 && (c === 0 || c === 2)))) return false;
    if (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) return false;
    if (a === 203 && b === 0 && c === 113) return false;
    return true;
  }
  if (family === 6) {
    const value = address.toLowerCase().split('%')[0]!;
    const mapped = value.match(/^(?:0*:)*ffff:(\d+\.\d+\.\d+\.\d+)$/) ?? value.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPublicAddress(mapped[1]!);
    const hexMapped = value.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (hexMapped) { const hi = parseInt(hexMapped[1]!, 16), lo = parseInt(hexMapped[2]!, 16); return isPublicAddress(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`); }
    if (value === '::' || value === '::1') return false;
    const first = parseInt(value.split(':')[0] || '0', 16);
    if ((first & 0xfe00) === 0xfc00 || (first & 0xffc0) === 0xfe80 || (first & 0xff00) === 0xff00) return false;
    if (value.startsWith('2001:db8') || value.startsWith('64:ff9b') || value.startsWith('100:')) return false;
    return true;
  }
  return false;
}

export type Resolver = (hostname: string) => Promise<string[]>;
const systemResolver: Resolver = (hostname) => new Promise((resolve, reject) => dnsLookup(hostname, { all: true, verbatim: true }, (error, addresses) => error ? reject(error) : resolve(addresses.map((entry) => entry.address))));

export type Fetched = { status: number; location?: string; contentType: string; body: string };
export type PageFetcher = (url: URL, address: string) => Promise<Fetched>;

/** One GET pinned to `address`; the body is cut at PREVIEW_MAX_BYTES and decoded as UTF-8. */
const httpsFetcher: PageFetcher = (url, address) => new Promise((resolve, reject) => {
  const req = request({
    host: url.hostname, servername: url.hostname, path: `${url.pathname}${url.search}`, method: 'GET', timeout: PREVIEW_TIMEOUT_MS,
    headers: { Accept: 'text/html,application/xhtml+xml', 'Accept-Language': 'en,ru;q=0.8', 'User-Agent': 'LMSLinkPreview/1.0' },
    lookup: (_host, options, callback) => { const family = isIP(address); if ((options as { all?: boolean }).all) callback(null, [{ address, family }] as never, undefined as never); else callback(null, address, family); },
  }, (response) => {
    const chunks: Buffer[] = []; let size = 0;
    const type = String(response.headers['content-type'] ?? '');
    if ((response.statusCode ?? 0) >= 300 || !/^text\/html|^application\/xhtml\+xml/i.test(type)) { response.resume(); resolve({ status: response.statusCode ?? 0, location: response.headers.location, contentType: type, body: '' }); return; }
    response.on('data', (chunk: Buffer) => {
      size += chunk.length; chunks.push(chunk);
      if (size >= PREVIEW_MAX_BYTES) { response.destroy(); }
    });
    const done = () => resolve({ status: response.statusCode ?? 0, location: response.headers.location, contentType: type, body: Buffer.concat(chunks).subarray(0, PREVIEW_MAX_BYTES).toString('utf8') });
    response.on('end', done); response.on('close', done); response.on('error', reject);
  });
  req.on('timeout', () => req.destroy(new Error('timeout'))); req.on('error', reject); req.end();
});

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (value: string) => value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code: string) => {
  if (code[0] === '#') { const point = code[1]!.toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10); return Number.isFinite(point) && point > 31 && point < 0x10ffff ? String.fromCodePoint(point) : ''; }
  return ENTITIES[code.toLowerCase()] ?? match;
});
/** Plain text only: tags are stripped until none is left, then entities are decoded (the result is only ever rendered as text). */
function stripMarkup(value: string): string {
  let text = value;
  for (let guard = 0; guard < 10; guard += 1) {
    const next = text.replace(/<[^<>]*>/g, ' ');
    if (next === text) break;
    text = next;
  }
  return decode(text.replace(/[<>]/g, ' '));
}
const clean = (value: string | undefined, max: number) => stripMarkup(value ?? '').replace(/\p{Cc}+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

function metaTags(html: string): Map<string, string> {
  const result = new Map<string, string>();
  for (const tag of html.slice(0, PREVIEW_MAX_BYTES).matchAll(/<meta\b((?:[^>"']|"[^"]*"|'[^']*')*)>/gi)) {
    const attributes = new Map<string, string>();
    for (const attr of tag[1]!.matchAll(/([a-zA-Z:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attributes.set(attr[1]!.toLowerCase(), attr[2] ?? attr[3] ?? '');
    const key = (attributes.get('property') ?? attributes.get('name') ?? '').toLowerCase(), content = attributes.get('content');
    if (key && content !== undefined && !result.has(key)) result.set(key, content);
  }
  return result;
}

/** Turns the first bytes of a page into the stored preview; every text is plain, the picture must be a public HTTPS address. */
export function parsePreview(html: string, pageUrl: string): LongreadLinkPreview {
  const meta = metaTags(html);
  const titleTag = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  let imageUrl: string | null = null;
  const image = meta.get('og:image:secure_url') ?? meta.get('og:image') ?? meta.get('twitter:image');
  if (image) { try { imageUrl = canonicalHttpsUrl(new URL(decode(image).trim(), pageUrl).href); } catch { imageUrl = null; } }
  return {
    url: canonicalHttpsUrl(pageUrl), imageUrl,
    title: clean(meta.get('og:title') ?? meta.get('twitter:title') ?? titleTag, 200),
    description: clean(meta.get('og:description') ?? meta.get('twitter:description') ?? meta.get('description'), 500),
    siteName: clean(meta.get('og:site_name'), 100),
  };
}

export async function fetchLinkPreview(input: string, deps: { resolve?: Resolver; fetchPage?: PageFetcher } = {}): Promise<LongreadLinkPreview> {
  const resolve = deps.resolve ?? systemResolver, fetchPage = deps.fetchPage ?? httpsFetcher;
  let current = canonicalHttpsUrl(input.trim());
  if (!current) throw new BadRequestException('Only public HTTPS addresses are supported');
  for (let hop = 0; hop <= PREVIEW_MAX_REDIRECTS; hop += 1) {
    const url = new URL(current);
    let addresses: string[];
    try { addresses = isIP(url.hostname) ? [url.hostname] : await resolve(url.hostname); } catch { throw new BadGatewayException('The page could not be reached'); }
    // One non-public answer is enough to refuse: a mixed answer is how DNS rebinding hides an internal address.
    if (!addresses.length || addresses.some((address) => !isPublicAddress(address))) throw new BadRequestException('Only public HTTPS addresses are supported');
    let page: Fetched;
    try { page = await fetchPage(url, addresses[0]!); } catch { throw new BadGatewayException('The page could not be reached'); }
    if (page.status >= 300 && page.status < 400 && page.location) {
      const target = page.location;
      const next = ((): string | null => { try { return canonicalHttpsUrl(new URL(target, url).href); } catch { return null; } })();
      if (!next) throw new BadRequestException('Only public HTTPS addresses are supported');
      current = next; continue;
    }
    if (page.status < 200 || page.status >= 300 || !page.body) throw new BadGatewayException('The page could not be read');
    const preview = parsePreview(page.body, current);
    if (!preview.title) preview.title = clean(url.hostname, 200);
    return preview;
  }
  throw new BadGatewayException('The page redirects too many times');
}
