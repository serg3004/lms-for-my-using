import { BadRequestException } from '@nestjs/common';
import { FONT_MIME_TYPES, validateUploadFile, validateUploadMetadata } from './upload.validation.js';
import { MAX_FONT_FILE_BYTES } from '@lms/shared/longread-theme';
import { inspectLongreadMedia } from './longread-media.validation.js';
import { inspectCompound, inspectZip } from './longread-documents.validation.js';
import { refuseFile, type RangeReader } from './longread-file-refusal.js';
import { validateLottie } from './longread-lottie.validation.js';
import { validateSvg } from './longread-svg.validation.js';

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

/**
 * A multipart form carries the file name as UTF-8 bytes, but the form parser reads it as Latin-1, so «Снимок экрана.png» arrives as
 * mojibake and never equals the declared name. Reading those bytes back as UTF-8 returns the real name; a name that is plain Latin-1
 * text (not valid UTF-8 once re-read) is left as it is.
 */
export function repairUploadedFileName(name: string): string {
  if (!/[\u0080-\u00ff]/.test(name) || /[\u0100-\uffff]/.test(name)) return name;
  const decoded = Buffer.from(name, 'latin1').toString('utf8');
  return decoded.includes('\uFFFD') ? name : decoded;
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
  if (isLongreadFont(file.mimeType) && (head.length < 44 || head.readUInt32BE(8) !== file.sizeBytes)) refuseFile();
  if (isLongreadAudio(file.mimeType) || isLongreadVideo(file.mimeType)) await inspectLongreadMedia(file.mimeType, file.sizeBytes, head, range);
  const extension = file.fileName.split('.').at(-1)!.toLowerCase();
  if (['docx', 'pptx', 'xlsx'].includes(extension)) await inspectZip(extension, file.sizeBytes, range);
  if (['doc', 'ppt', 'xls'].includes(extension)) await inspectCompound(extension, head, file.sizeBytes, range);
}
