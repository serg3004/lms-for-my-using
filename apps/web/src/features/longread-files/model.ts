import { imageMotionSchema } from '@lms/shared/longread-visual';
import type { LongreadImage } from '../../shared/api/longreads.js';

export const fileTypes: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', jfif: 'image/jpeg', png: 'image/png', bmp: 'image/bmp', avif: 'image/avif', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', json: 'application/json', pdf: 'application/pdf',
  doc: 'application/msword', ppt: 'application/vnd.ms-powerpoint', xls: 'application/vnd.ms-excel',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  mp3: 'audio/mpeg', wav: 'audio/wav', mp4: 'video/mp4', webm: 'video/webm',
  woff2: 'font/woff2', woff: 'font/woff',
};
/** PR 590: `animatedImage` = GIF/WebP/APNG(.png)/SVG, `lottie` = Lottie JSON. */
export type FileCategory = 'image' | 'attachments' | 'audio' | 'video' | 'font' | 'animatedImage' | 'lottie';
const animatedImageTypes = new Set(['image/gif', 'image/webp', 'image/png', 'image/svg+xml']);
/** SVG and Lottie are checked as text on the server and stay small. */
export const MAX_TEXT_ANIMATION_BYTES = 1024 * 1024;
/** PR 557: a font file stays well under the 50 MB of the other files. */
export const MAX_FONT_BYTES = 2 * 1024 * 1024;
const categoryOf = (kind: boolean | FileCategory): FileCategory => typeof kind === 'boolean' ? kind ? 'image' : 'attachments' : kind;
const matchesCategory = (mime: string, kind: FileCategory) => kind === 'attachments' ? mime.startsWith('application/') && mime !== 'application/json'
  : kind === 'animatedImage' ? animatedImageTypes.has(mime) : kind === 'lottie' ? mime === 'application/json' : mime.startsWith(`${kind}/`);
export const acceptFiles = (kind: boolean | FileCategory) => Object.keys(fileTypes).filter((ext) => matchesCategory(fileTypes[ext]!, categoryOf(kind))).map((ext) => `.${ext}`).join(',');
/** `max`: how many files one choice may hold; a gallery takes several pictures at once (PR 635). */
export function prepareFiles(raw: File[], kind: boolean | FileCategory, max?: number): File[] {
  const category = categoryOf(kind);
  if (!raw.length || raw.length > (max ?? (category === 'attachments' ? 20 : 1))) throw new Error('batch');
  return raw.map((file) => {
    const type = fileTypes[file.name.split('.').at(-1)?.toLowerCase() ?? ''];
    if (!type || !matchesCategory(type, category)) throw new Error('type');
    if (!file.size || file.size > (category === 'font' ? MAX_FONT_BYTES : category === 'lottie' || type === 'image/svg+xml' ? MAX_TEXT_ANIMATION_BYTES : 50 * 1024 * 1024)) throw new Error('size');
    return new File([file], file.name, { type });
  });
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function isImageContent(raw: unknown): raw is LongreadImage {
  if (!raw || typeof raw !== 'object') return false;
  const image = raw as LongreadImage;
  return (image.fileId === null || typeof image.fileId === 'string' && uuid.test(image.fileId)) && (image.decorative === undefined || typeof image.decorative === 'boolean') && typeof image.alt === 'string' && image.alt.length <= 2000 && typeof image.caption === 'string' && image.caption.length <= 24000 && Number.isInteger(image.width) && image.width >= 10 && image.width <= 100 && ['start', 'center', 'end'].includes(image.align) && (image.motion === undefined || imageMotionSchema.safeParse(image.motion).success);
}
export function isAttachmentsContent(raw: unknown): raw is { files: { fileId: string; label?: string }[] } {
  if (!raw || typeof raw !== 'object') return false;
  const files = (raw as { files?: unknown }).files;
  return Array.isArray(files) && files.every((file) => file && typeof file.fileId === 'string' && uuid.test(file.fileId) && (file.label === undefined || typeof file.label === 'string'));
}

const extensionOf: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp' };
/** The real picture format from the first bytes, or null when it is not one the server accepts as a picture. */
export function sniffImageType(head: Uint8Array): string | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...head.slice(from, to));
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return 'image/jpeg';
  if (head[0] === 0x89 && ascii(1, 4) === 'PNG') return 'image/png';
  if (ascii(0, 3) === 'GIF') return 'image/gif';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  return null;
}
/**
 * Phones and the web often save a picture under the wrong extension (a WebP named ".jpg", a HEIC or AVIF photo, a BMP).
 * The upload takes the picture as what it really is: the name and type follow the content, and a format the server does not
 * accept is converted to JPEG in the browser when the browser can open it.
 */
export async function normalizeImageFile(file: File): Promise<File> {
  if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') return file;
  try {
    const type = sniffImageType(new Uint8Array(await file.slice(0, 16).arrayBuffer()));
    const base = file.name.replace(/\.[^.]*$/, '') || 'image';
    if (type) return type === file.type && file.name.toLowerCase().endsWith(`.${extensionOf[type]}`) ? file : new File([file], `${base}.${extensionOf[type]}`, { type });
    const bitmap = await createImageBitmap(file), canvas = document.createElement('canvas');
    canvas.width = bitmap.width; canvas.height = bitmap.height;
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0); bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
    return blob ? new File([blob], `${base}.jpg`, { type: 'image/jpeg' }) : file;
  } catch { return file; }
}
