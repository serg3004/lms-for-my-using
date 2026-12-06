import { imageMotionSchema } from '@lms/shared/longread-visual';
import type { LongreadImage } from '../../shared/api/longreads.js';

export const fileTypes: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', json: 'application/json', pdf: 'application/pdf',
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
