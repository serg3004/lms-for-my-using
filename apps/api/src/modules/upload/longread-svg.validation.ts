import { refuseFile } from './longread-file-refusal.js';

const isSpace = (char: string | undefined) => char === ' ' || char === '\t' || char === '\n' || char === '\r' || char === '\f';
const embeddedPicture = /^data:image\/(?:png|jpeg|gif|webp);base64,/i;
/** Every value of the attributes named `href`, `src` (also with a prefix such as `xlink:`), found by scanning once, never by a backtracking pattern. */
function addressValues(text: string): string[] {
  const lower = text.toLowerCase(), values: string[] = [];
  for (const name of ['href', 'src']) {
    for (let at = lower.indexOf(name); at !== -1; at = lower.indexOf(name, at + name.length)) {
      let cursor = at + name.length;
      while (isSpace(lower[cursor])) cursor += 1;
      if (lower[cursor] !== '=') continue;
      cursor += 1;
      while (isSpace(lower[cursor])) cursor += 1;
      const quote = text[cursor];
      let start = cursor, end = cursor;
      if (quote === '"' || quote === "'") { start = cursor + 1; end = text.indexOf(quote, start); if (end < 0) end = text.length; }
      else while (end < text.length && !isSpace(text[end]) && text[end] !== '>') end += 1;
      values.push(text.slice(start, end).trim());
    }
  }
  return values;
}
/** The text inside every `url(...)`, without quotes. */
function cssAddresses(text: string): string[] {
  const lower = text.toLowerCase(), values: string[] = [];
  for (let at = lower.indexOf('url('); at !== -1; at = lower.indexOf('url(', at + 4)) {
    const end = lower.indexOf(')', at + 4);
    values.push(text.slice(at + 4, end < 0 ? text.length : end).trim().replace(/^["']|["']$/g, '').trim());
  }
  return values;
}
/** The root element must be `<svg`, after an optional BOM, XML declaration and comments (skipped by position, not by pattern). */
function startsWithSvg(text: string): boolean {
  let at = 0;
  const skipSpace = () => { while (at < text.length && (isSpace(text[at]) || text[at] === '\uFEFF')) at += 1; };
  skipSpace();
  if (text.startsWith('<?xml', at) && isSpace(text[at + 5])) { const end = text.indexOf('?>', at); if (end < 0) return false; at = end + 2; skipSpace(); }
  while (text.startsWith('<!--', at)) { const end = text.indexOf('-->', at + 4); if (end < 0) return false; at = end + 3; skipSpace(); }
  const next = text[at + 4];
  return text.slice(at, at + 4).toLowerCase() === '<svg' && (isSpace(next) || next === '>' || next === '/');
}

// Tags are checked one by one: the text is cut at every `<`, so each piece is looked at once.
const forbidden = ['script', 'foreignobject', 'iframe', 'embed', 'object', 'audio', 'video', 'canvas', 'link', 'meta', 'base', 'form', 'input', 'button', 'textarea', 'select', 'handler', 'listener'];
const animated = ['animate', 'set', 'animatetransform', 'animatemotion'];

function tagName(piece: string) {
  let start = 0;
  while (isSpace(piece[start])) start += 1;
  let end = start;
  while (end < piece.length && /[a-z0-9:_-]/.test(piece[end]!)) end += 1;
  return piece.slice(start, end);
}

/** Whether the `on` found at `at` starts an attribute name that is given a value. */
function isHandlerAt(tag: string, at: number) {
  const before = tag[at - 1];
  if (at === 0 || !(isSpace(before) || before === '"' || before === "'" || before === '/')) return false;
  let cursor = at + 2;
  while (cursor < tag.length && tag[cursor]! >= 'a' && tag[cursor]! <= 'z') cursor += 1;
  if (cursor === at + 2) return false;
  while (isSpace(tag[cursor])) cursor += 1;
  return tag[cursor] === '=';
}

// An event handler is an attribute starting with `on`; it follows a space, a quote or a slash inside the tag.
function hasEventHandler(tag: string) {
  for (let at = tag.indexOf('on'); at !== -1; at = tag.indexOf('on', at + 2)) if (isHandlerAt(tag, at)) return true;
  return false;
}

function isSafeTag(piece: string) {
  const name = tagName(piece);
  if (forbidden.includes(name)) return false;
  const tag = piece.slice(0, piece.indexOf('>') < 0 ? piece.length : piece.indexOf('>'));
  if (animated.includes(name) && /attributename\s*=\s*["']?\s*(?:[a-z]+:)?(?:href|src)/.test(tag)) return false;
  return !hasEventHandler(tag);
}

/** No DOCTYPE or entities, no processing instruction but the XML declaration, no script-like text in styles. */
function hasSafeMarkup(lower: string) {
  if (lower.includes('<!doctype') || lower.includes('<!entity')) return false;
  for (let at = lower.indexOf('<?'); at !== -1; at = lower.indexOf('<?', at + 2)) if (!(lower.startsWith('<?xml', at) && isSpace(lower[at + 5]))) return false;
  return !/javascript\s*:|expression\s*\(|@import|-moz-binding|behaviou?r\s*:/.test(lower);
}

const isInnerAddress = (value: string) => value.startsWith('#') || (embeddedPicture.test(value) && /^[A-Za-z0-9+/=\s,;:-]*$/.test(value));

function hasOnlyInnerAddresses(text: string) {
  if (!addressValues(text).every(isInnerAddress)) return false;
  return cssAddresses(text).every((value) => value.startsWith('#') || embeddedPicture.test(value));
}

/**
 * PR 590: an SVG is refused (never rewritten) when it could run code or load anything from outside: no DOCTYPE or entities, no script,
 * foreignObject, embedded documents, event handlers, processing instructions, and every address (`href`, `src`, CSS `url()`) must point
 * inside the file (`#id`) or carry an embedded picture. The reader only ever shows it through an <img>, where scripts cannot run either.
 * The file is read by scanning, and the few patterns used are anchored on one character, so a hostile file of 1 MiB cannot make it slow.
 */
export function validateSvg(bytes: Buffer) {
  let text: string;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return refuseFile(); }
  if (!startsWithSvg(text)) refuseFile();
  const lower = text.toLowerCase();
  if (!hasSafeMarkup(lower)) refuseFile();
  if (!lower.split('<').slice(1).every(isSafeTag)) refuseFile();
  if (!hasOnlyInnerAddresses(text)) refuseFile();
}
