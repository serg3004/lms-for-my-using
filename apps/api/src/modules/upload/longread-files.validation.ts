import { BadRequestException } from '@nestjs/common';
import { FONT_MIME_TYPES, MAX_ZIP_COMPRESSION_RATIO, MAX_ZIP_ENTRY_COUNT, MAX_ZIP_UNCOMPRESSED_BYTES, validateUploadFile, validateUploadMetadata } from './upload.validation.js';
import { MAX_FONT_FILE_BYTES } from '@lms/shared/longread-theme';
import { inspectLongreadMedia } from './longread-media.validation.js';

const LOTTIE_MIME_TYPE = 'application/json';
const SVG_MIME_TYPE = 'image/svg+xml';
const MAX_LOTTIE_BYTES = 1024 * 1024;
const MAX_SVG_BYTES = 1024 * 1024;
const extraTypes = new Set([...FONT_MIME_TYPES, LOTTIE_MIME_TYPE, SVG_MIME_TYPE]);

export const LONGREAD_FILE_TYPES: Record<string, string[]> = {
  'image/jpeg': ['jpg', 'jpeg'], 'image/png': ['png'], 'image/gif': ['gif'], 'image/webp': ['webp'], [SVG_MIME_TYPE]: ['svg'],
  'audio/mpeg': ['mp3'], 'audio/wav': ['wav'], 'video/mp4': ['mp4'], 'video/webm': ['webm'],
  'font/woff2': ['woff2'], 'font/woff': ['woff'],
  [LOTTIE_MIME_TYPE]: ['json'],
  'application/pdf': ['pdf'], 'application/msword': ['doc'], 'application/vnd.ms-powerpoint': ['ppt'], 'application/vnd.ms-excel': ['xls'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['docx'],
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': ['pptx'],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['xlsx'],
};
export const isLongreadImage = (mimeType: string) => mimeType.startsWith('image/') && Object.hasOwn(LONGREAD_FILE_TYPES, mimeType);
export const isLongreadAudio = (mimeType: string) => ['audio/mpeg', 'audio/wav'].includes(mimeType);
export const isLongreadVideo = (mimeType: string) => ['video/mp4', 'video/webm'].includes(mimeType);
export const isLongreadFont = (mimeType: string) => FONT_MIME_TYPES.has(mimeType);
export const isLongreadAnimation = (mimeType: string) => mimeType === LOTTIE_MIME_TYPE || mimeType === 'image/gif';
export const isLongreadLottie = (mimeType: string) => mimeType === LOTTIE_MIME_TYPE;
export const isLongreadAttachment = (mimeType: string) => Object.hasOwn(LONGREAD_FILE_TYPES, mimeType) && !isLongreadFont(mimeType) && !isLongreadImage(mimeType) && !isLongreadAudio(mimeType) && !isLongreadVideo(mimeType) && !isLongreadAnimation(mimeType);
export function validateLongreadFileMetadata(fileName: string, mimeType: string, sizeBytes: number) {
  validateUploadMetadata(fileName, mimeType, sizeBytes, extraTypes);
  if (isLongreadFont(mimeType) && sizeBytes > MAX_FONT_FILE_BYTES) throw new BadRequestException('A font file must not exceed 2 MiB');
  if (mimeType === LOTTIE_MIME_TYPE && sizeBytes > MAX_LOTTIE_BYTES) throw new BadRequestException('A Lottie file must not exceed 1 MiB');
  if (mimeType === SVG_MIME_TYPE && sizeBytes > MAX_SVG_BYTES) throw new BadRequestException('An SVG file must not exceed 1 MiB');
  const extension = fileName.split('.').at(-1)?.toLowerCase();
  if (!extension || !LONGREAD_FILE_TYPES[mimeType]?.includes(extension) || /[\\/]/.test(fileName)) throw new BadRequestException('File extension does not match an allowed longread type');
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const normalizeFileId = (raw: unknown): string | null => typeof raw === 'string' && UUID.test(raw) ? raw.toLowerCase() : null;
export function collectFileIds(value: unknown, found = new Set<string>()): Set<string> {
  if (Array.isArray(value)) value.forEach((item) => collectFileIds(item, found));
  else if (value && typeof value === 'object') for (const [key, item] of Object.entries(value)) {
    if (key === 'fileId' && typeof item === 'string' && UUID.test(item)) found.add(item.toLowerCase()); else collectFileIds(item, found);
  }
  return found;
}

type RangeReader = (start: number, end: number) => Promise<Buffer>;
const fail = (): never => { throw new BadRequestException('File content does not match its declared type or is unsafe'); };

/** PR 590: limits of a Lottie animation. It is data, never code: expressions, outside files and fonts are refused. */
export const MAX_LOTTIE_LAYERS = 300;
const MAX_LOTTIE_DEPTH = 64;
const MAX_LOTTIE_NODES = 400_000;
const MAX_LOTTIE_SIDE = 4096;
const MAX_LOTTIE_FRAME_RATE = 120;

function validateLottie(bytes: Buffer) {
  let data: { v?: unknown; fr?: unknown; w?: unknown; h?: unknown; ip?: unknown; op?: unknown; layers?: unknown; assets?: unknown; fonts?: unknown } | null;
  try {
    data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    return fail();
  }
  const dimension = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value > 0;
  if (!data || typeof data.v !== 'string' || !/^\d+(?:\.\d+){1,3}$/.test(data.v) ||
    !dimension(data.fr) || !dimension(data.w) || !dimension(data.h) ||
    typeof data.ip !== 'number' || typeof data.op !== 'number' || !Number.isFinite(data.ip) || !Number.isFinite(data.op) ||
    data.op <= data.ip || !Array.isArray(data.layers)) fail();
  const animation = data!;
  if ((animation.fr as number) > MAX_LOTTIE_FRAME_RATE || (animation.w as number) > MAX_LOTTIE_SIDE || (animation.h as number) > MAX_LOTTIE_SIDE) fail();
  let layers = (animation.layers as unknown[]).length;
  if (Array.isArray(animation.assets)) for (const asset of animation.assets as Record<string, unknown>[]) {
    if (Array.isArray(asset?.layers)) layers += asset.layers.length;
    // A picture asset may only carry its pixels inside the file; a path or an address would make the player load an outside file.
    if (asset && typeof asset === 'object' && 'p' in asset && !(typeof asset.p === 'string' && /^data:image\/(?:png|jpeg|gif|webp);base64,/i.test(asset.p) && !asset.u)) fail();
  }
  if (layers > MAX_LOTTIE_LAYERS) fail();
  const fontList = (animation.fonts as { list?: unknown } | undefined)?.list;
  if (Array.isArray(fontList) && fontList.some((font) => font && typeof font === 'object' && ('fPath' in font || 'fOrigin' in font && (font as { fOrigin?: unknown }).fOrigin !== 'n'))) fail();
  // Expressions are JavaScript stored as text under the key `x` of an animated property; bezier handles use `x` with numbers.
  const stack: [unknown, number][] = [[animation, 0]];
  for (let nodes = 0; stack.length; nodes++) {
    const [value, depth] = stack.pop()!;
    if (nodes > MAX_LOTTIE_NODES || depth > MAX_LOTTIE_DEPTH) fail();
    if (Array.isArray(value)) { for (const item of value) if (item && typeof item === 'object') stack.push([item, depth + 1]); continue; }
    if (!value || typeof value !== 'object') continue;
    for (const [key, item] of Object.entries(value)) {
      if (key === 'x' && typeof item === 'string') fail();
      if (item && typeof item === 'object') stack.push([item, depth + 1]);
    }
  }
}

/**
 * PR 590: an SVG is refused (never rewritten) when it could run code or load anything from outside: no DOCTYPE or entities, no script,
 * foreignObject, embedded documents, event handlers, processing instructions, and every address (`href`, `src`, CSS `url()`) must point
 * inside the file (`#id`) or carry an embedded picture. The reader only ever shows it through an <img>, where scripts cannot run either.
 */
function validateSvg(bytes: Buffer) {
  let text: string;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return fail(); }
  const body = text.replace(/^\uFEFF/, '').trimStart();
  if (!/^(?:<\?xml\s[^>]*\?>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(body)) fail();
  if (/<!(?:doctype|entity)/i.test(text) || /<\?(?!xml\s)/i.test(text)) fail();
  if (/<\s*(?:script|foreignobject|iframe|embed|object|audio|video|canvas|link|meta|base|form|input|button|textarea|select|handler|listener)\b/i.test(text)) fail();
  if (/[\s"'/]on[a-z]+\s*=/i.test(text) || /javascript\s*:|expression\s*\(|@import|-moz-binding|behaviou?r\s*:/i.test(text)) fail();
  for (const match of text.matchAll(/(?:^|[\s"'/])((?:[a-z][a-z0-9_.-]*:)?(?:href|src))\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)) {
    const value = (match[2] ?? match[3] ?? match[4] ?? '').trim();
    if (!/^#[^\s]*$/.test(value) && !/^data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/=\s]*$/i.test(value)) fail();
  }
  for (const match of text.matchAll(/url\(\s*(['"]?)([^)'"]*)\1\s*\)/gi)) {
    const value = (match[2] ?? '').trim();
    if (!value.startsWith('#') && !/^data:image\/(?:png|jpeg|gif|webp);base64,/i.test(value)) fail();
  }
  // An animation may change any attribute but never an address.
  if (/<\s*(?:animate|set|animatetransform|animatemotion)\b[^>]*attributename\s*=\s*["']?\s*(?:[a-z]+:)?(?:href|src)/i.test(text)) fail();
}

export function validateBufferedLongreadFile(file: Express.Multer.File) {
  validateLongreadFileMetadata(file.originalname, file.mimetype, file.size);
  if (file.mimetype === LOTTIE_MIME_TYPE) validateLottie(file.buffer);
  else if (file.mimetype === SVG_MIME_TYPE) validateSvg(file.buffer);
  else validateUploadFile(file, FONT_MIME_TYPES);
}

/** Shared post-scan validator for buffered and multipart uploads. Each range is at most 1 MiB. */
export async function validateLongreadObject(file: { fileName: string; mimeType: string; sizeBytes: number }, range: RangeReader) {
  validateLongreadFileMetadata(file.fileName, file.mimeType, file.sizeBytes);
  if (file.mimeType === LOTTIE_MIME_TYPE) return validateLottie(await range(0, file.sizeBytes - 1));
  if (file.mimeType === SVG_MIME_TYPE) return validateSvg(await range(0, file.sizeBytes - 1));
  const head = await range(0, Math.min(file.sizeBytes, 8192) - 1);
  validateUploadFile({ originalname: file.fileName, mimetype: file.mimeType, size: file.sizeBytes, buffer: head } as Express.Multer.File, FONT_MIME_TYPES);
  if (isLongreadFont(file.mimeType) && (head.length < 44 || head.readUInt32BE(8) !== file.sizeBytes)) fail();
  if (isLongreadAudio(file.mimeType) || isLongreadVideo(file.mimeType)) await inspectLongreadMedia(file.mimeType, file.sizeBytes, head, range);
  const extension = file.fileName.split('.').at(-1)!.toLowerCase();
  if (['docx', 'pptx', 'xlsx'].includes(extension)) await inspectZip(extension, file.sizeBytes, range);
  if (['doc', 'ppt', 'xls'].includes(extension)) await inspectCompound(extension, head, file.sizeBytes, range);
}
async function inspectZip(extension: string, size: number, range: RangeReader) {
  const start = Math.max(0, size - 65557), tail = await range(start, size - 1);
  let eocd = -1;
  for (let i = tail.length - 22; i >= 0; i--) if (tail.readUInt32LE(i) === 0x06054b50 && i + 22 + tail.readUInt16LE(i + 20) === tail.length) { eocd = i; break; }
  if (eocd < 0) fail();
  const count = tail.readUInt16LE(eocd + 10), length = tail.readUInt32LE(eocd + 12), offset = tail.readUInt32LE(eocd + 16);
  if (!count || count > MAX_ZIP_ENTRY_COUNT || !length || length > 1024 * 1024 || offset + length > start + eocd || tail.readUInt32LE(eocd + 4) !== 0) fail();
  const central = await range(offset, offset + length - 1), names = new Set<string>();
  let position = 0, total = 0;
  for (let i = 0; i < count; i++) {
    if (position + 46 > central.length || central.readUInt32LE(position) !== 0x02014b50) fail();
    const flags = central.readUInt16LE(position + 8), compressed = central.readUInt32LE(position + 20), expanded = central.readUInt32LE(position + 24);
    const n = central.readUInt16LE(position + 28), extra = central.readUInt16LE(position + 30), comment = central.readUInt16LE(position + 32);
    const next = position + 46 + n + extra + comment;
    if (next > central.length || flags & 1 || expanded === 0xffffffff || compressed === 0xffffffff || (expanded && (!compressed || expanded / compressed > MAX_ZIP_COMPRESSION_RATIO))) fail();
    total += expanded; if (total > MAX_ZIP_UNCOMPRESSED_BYTES) fail();
    const name = central.subarray(position + 46, position + 46 + n).toString('utf8');
    if (name.startsWith('/') || name.includes('\\') || name.split('/').includes('..') || names.has(name)) fail();
    names.add(name); position = next;
  }
  const required = { docx: 'word/document.xml', pptx: 'ppt/presentation.xml', xlsx: 'xl/workbook.xml' }[extension];
  if (position !== central.length || !names.has('[Content_Types].xml') || !required || !names.has(required)) fail();
}
async function inspectCompound(extension: string, head: Buffer, size: number, range: RangeReader) {
  if (head.length < 512 || head.readUInt16LE(28) !== 0xfffe || ![9, 12].includes(head.readUInt16LE(30))) fail();
  const sectorSize = 2 ** head.readUInt16LE(30), entries = sectorSize / 4;
  const sector = async (id: number) => {
    const offset = (id + 1) * sectorSize;
    if (id >= 0xfffffffa || offset + sectorSize > size) fail();
    return range(offset, offset + sectorSize - 1);
  };
  const fat: number[] = [];
  for (let i = 0; i < 109; i++) { const id = head.readUInt32LE(76 + i * 4); if (id < 0xfffffffa) fat.push(id); }
  let difat = head.readUInt32LE(68); const visitedDifat = new Set<number>();
  while (difat < 0xfffffffa) {
    if (visitedDifat.has(difat) || visitedDifat.size >= 32) fail(); visitedDifat.add(difat);
    const bytes = await sector(difat);
    for (let i = 0; i < entries - 1; i++) { const id = bytes.readUInt32LE(i * 4); if (id < 0xfffffffa) fat.push(id); }
    difat = bytes.readUInt32LE(sectorSize - 4);
  }
  const expected = { doc: ['WordDocument'], ppt: ['PowerPoint Document'], xls: ['Workbook', 'Book'] }[extension]!;
  let directory = head.readUInt32LE(48); const seen = new Set<number>();
  while (directory < 0xfffffffa) {
    if (seen.has(directory) || seen.size >= 128) fail(); seen.add(directory);
    const bytes = await sector(directory);
    for (let i = 0; i < sectorSize; i += 128) {
      const nameLength = bytes.readUInt16LE(i + 64);
      if (bytes[i + 66] === 2 && nameLength >= 2 && nameLength <= 64 && nameLength % 2 === 0 && expected.includes(bytes.subarray(i, i + nameLength - 2).toString('utf16le'))) return;
    }
    const tableId = fat[Math.floor(directory / entries)]; if (tableId === undefined) fail();
    const table = await sector(tableId); directory = table.readUInt32LE((directory % entries) * 4);
  }
  fail();
}
