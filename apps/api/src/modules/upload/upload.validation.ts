import { BadRequestException } from '@nestjs/common';

export const MAX_UPLOAD_FILE_SIZE_BYTES = 50 * 1024 * 1024;
export const MAX_BUFFERED_UPLOAD_SIZE_BYTES = 8 * 1024 * 1024;
export const MAX_ZIP_ENTRY_COUNT = 1000;
export const MAX_ZIP_COMPRESSION_RATIO = 100;
export const MAX_ZIP_UNCOMPRESSED_BYTES = 250 * 1024 * 1024;

const MAX_FILENAME_BYTES = 255;

const PDF_MIME_TYPE = 'application/pdf';
const JPEG_MIME_TYPE = 'image/jpeg';
const PNG_MIME_TYPE = 'image/png';
const GIF_MIME_TYPE = 'image/gif';
const WEBP_MIME_TYPE = 'image/webp';
const MP4_MIME_TYPE = 'video/mp4';
const WEBM_MIME_TYPE = 'video/webm';
const MP3_MIME_TYPE = 'audio/mpeg';
const WAV_MIME_TYPE = 'audio/wav';
const DOCX_MIME_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const XLSX_MIME_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const PPTX_MIME_TYPE = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
const LEGACY_OFFICE_TYPES = new Set(['application/msword', 'application/vnd.ms-excel', 'application/vnd.ms-powerpoint']);
const ZIP_BASED_MIME_TYPES = new Set([DOCX_MIME_TYPE, XLSX_MIME_TYPE, PPTX_MIME_TYPE]);

const ALLOWED_MIME_TYPES = new Set([
  PDF_MIME_TYPE,
  JPEG_MIME_TYPE,
  PNG_MIME_TYPE,
  GIF_MIME_TYPE,
  WEBP_MIME_TYPE,
  MP4_MIME_TYPE,
  WEBM_MIME_TYPE,
  MP3_MIME_TYPE,
  WAV_MIME_TYPE,
  DOCX_MIME_TYPE,
  XLSX_MIME_TYPE,
  PPTX_MIME_TYPE,
  ...LEGACY_OFFICE_TYPES,
]);

/** PR 557: fonts are accepted only where the caller opts in (the longread theme); every other upload path still refuses them. */
export const FONT_MIME_TYPES: ReadonlySet<string> = new Set(['font/woff2', 'font/woff']);

export function validateUploadMetadata(fileName: string, mimeType: string, sizeBytes: number, extraTypes?: ReadonlySet<string>): void {
  validateFileName(fileName);
  if (!ALLOWED_MIME_TYPES.has(mimeType) && !extraTypes?.has(mimeType)) throw new BadRequestException(`File type "${mimeType}" is not allowed`);
  if (!Number.isSafeInteger(sizeBytes) || sizeBytes <= 0) throw new BadRequestException('File is empty');
  if (sizeBytes > MAX_UPLOAD_FILE_SIZE_BYTES) throw new BadRequestException('File exceeds maximum allowed size');
}

export function validateUploadFile(file: Express.Multer.File, extraTypes?: ReadonlySet<string>): void {
  validateUploadMetadata(file.originalname, file.mimetype, file.size, extraTypes);

  if (!matchesDeclaredMimeType(file.buffer, file.mimetype)) {
    throw new BadRequestException('File content does not match declared file type');
  }

  if (ZIP_BASED_MIME_TYPES.has(file.mimetype)) {
    checkZipArchiveSafety(file.buffer);
  }
}

/** PR 509: what a browser records with MediaRecorder; only the voice-comment path accepts these (Chrome/Firefox: webm/ogg, Safari: mp4). */
export const VOICE_NOTE_MIME_TYPES = ['audio/webm', 'audio/ogg', 'audio/mp4'] as const;
export const MAX_VOICE_NOTE_BYTES = 4 * 1024 * 1024;

/**
 * PR 509: a voice recording is accepted by its content, not by its name. The declared type may carry parameters
 * (`audio/webm;codecs=opus`); the stored type is the plain one. Returns that plain type.
 */
export function validateVoiceNoteFile(file: Express.Multer.File): string {
  const mimeType = (file.mimetype ?? '').split(';')[0]!.trim().toLowerCase();
  if (!(VOICE_NOTE_MIME_TYPES as readonly string[]).includes(mimeType)) throw new BadRequestException(`Voice recording type "${mimeType}" is not allowed`);
  if (!Number.isSafeInteger(file.size) || file.size <= 0 || !file.buffer?.length) throw new BadRequestException('Voice recording is empty');
  if (file.size > MAX_VOICE_NOTE_BYTES || file.buffer.length > MAX_VOICE_NOTE_BYTES) throw new BadRequestException('Voice recording is too large');
  const buffer = file.buffer;
  const matches = mimeType === 'audio/webm' ? startsWithBytes(buffer, [0x1a, 0x45, 0xdf, 0xa3])
    : mimeType === 'audio/ogg' ? buffer.subarray(0, 4).toString('ascii') === 'OggS'
      : buffer.subarray(4, 8).toString('ascii') === 'ftyp';
  if (!matches) throw new BadRequestException('Voice recording content does not match its declared type');
  return mimeType;
}

export function validateFileName(originalname: string): void {
  if (!originalname || originalname.length === 0) {
    throw new BadRequestException('File name is missing');
  }

  if (Buffer.byteLength(originalname, 'utf8') > MAX_FILENAME_BYTES) {
    throw new BadRequestException('File name is too long');
  }

  if (originalname.includes('\0')) {
    throw new BadRequestException('File name contains invalid characters');
  }

  if (originalname.includes('..') || originalname.startsWith('/') || originalname.startsWith('\\')) {
    throw new BadRequestException('File name contains path traversal characters');
  }

  for (const char of originalname) {
    if (char.charCodeAt(0) < 0x20) {
      throw new BadRequestException('File name contains invalid characters');
    }
  }
}

function checkZipArchiveSafety(buffer: Buffer): void {
  let offset = 0;
  let totalUncompressed = 0;
  let entryCount = 0;

  while (offset + 30 <= buffer.length) {
    if (
      buffer[offset] !== 0x50 ||
      buffer[offset + 1] !== 0x4b ||
      buffer[offset + 2] !== 0x03 ||
      buffer[offset + 3] !== 0x04
    ) {
      break;
    }

    entryCount++;
    if (entryCount > MAX_ZIP_ENTRY_COUNT) {
      throw new BadRequestException('Archive contains too many entries');
    }

    const flags = buffer.readUInt16LE(offset + 6);
    const hasDataDescriptor = (flags & 0x08) !== 0;
    const compressedSize = buffer.readUInt32LE(offset + 18);
    const uncompressedSize = buffer.readUInt32LE(offset + 22);
    const fileNameLength = buffer.readUInt16LE(offset + 26);
    const extraLength = buffer.readUInt16LE(offset + 28);

    if (!hasDataDescriptor && compressedSize > 0 && uncompressedSize > 0) {
      if (uncompressedSize / compressedSize > MAX_ZIP_COMPRESSION_RATIO) {
        throw new BadRequestException('Archive compression ratio exceeds safe limit');
      }

      totalUncompressed += uncompressedSize;
      if (totalUncompressed > MAX_ZIP_UNCOMPRESSED_BYTES) {
        throw new BadRequestException('Archive uncompressed size exceeds safe limit');
      }
    }

    const nextOffset = offset + 30 + fileNameLength + extraLength + compressedSize;
    if (nextOffset <= offset) break;
    offset = nextOffset;
  }
}

const ascii = (buffer: Buffer, start: number, end: number) => buffer.subarray(start, end).toString('ascii');
const signature = (bytes: readonly number[]) => (buffer: Buffer) => startsWithBytes(buffer, bytes);
const isZip = signature([0x50, 0x4b, 0x03, 0x04]);
const isCompound = signature([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);

/** How the content of each accepted type starts. */
const CONTENT_SIGNATURES: ReadonlyArray<readonly [string, (buffer: Buffer) => boolean]> = [
  [PDF_MIME_TYPE, signature([0x25, 0x50, 0x44, 0x46])],
  [JPEG_MIME_TYPE, signature([0xff, 0xd8, 0xff])],
  [PNG_MIME_TYPE, signature([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
  [GIF_MIME_TYPE, (buffer) => ascii(buffer, 0, 6) === 'GIF87a' || ascii(buffer, 0, 6) === 'GIF89a'],
  [WEBP_MIME_TYPE, (buffer) => ascii(buffer, 0, 4) === 'RIFF' && ascii(buffer, 8, 12) === 'WEBP'],
  [MP4_MIME_TYPE, (buffer) => ascii(buffer, 4, 8) === 'ftyp'],
  [WEBM_MIME_TYPE, signature([0x1a, 0x45, 0xdf, 0xa3])],
  // MP3 files either start with an ID3 metadata header or an MPEG audio frame.
  [MP3_MIME_TYPE, (buffer) => ascii(buffer, 0, 3) === 'ID3' || (buffer.length >= 2 && buffer[0] === 0xff && (buffer[1]! & 0xe0) === 0xe0)],
  [WAV_MIME_TYPE, (buffer) => ascii(buffer, 0, 4) === 'RIFF' && ascii(buffer, 8, 12) === 'WAVE'],
  ['font/woff2', (buffer) => buffer.subarray(0, 4).toString('latin1') === 'wOF2'],
  ['font/woff', (buffer) => buffer.subarray(0, 4).toString('latin1') === 'wOFF'],
  ...[...LEGACY_OFFICE_TYPES].map((type) => [type, isCompound] as const),
  ...[...ZIP_BASED_MIME_TYPES].map((type) => [type, isZip] as const),
];

function matchesDeclaredMimeType(buffer: Buffer, mimeType: string): boolean {
  // Compared one by one: the type comes from the request and must not be what picks the function to call.
  return CONTENT_SIGNATURES.some(([type, matches]) => type === mimeType && matches(buffer));
}

function startsWithBytes(buffer: Buffer, bytes: readonly number[]): boolean {
  if (buffer.length < bytes.length) {
    return false;
  }

  return bytes.every((byte, index) => buffer[index] === byte);
}
