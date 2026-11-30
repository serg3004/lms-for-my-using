import { BadRequestException, PayloadTooLargeException, type HttpException } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { open } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { z } from 'zod';
import { assessmentImageIdSchema, assessmentImageTypes } from '@lms/shared/longread-media';

import { frozenAssessmentQuestionSchema } from '../../common/assessment-frozen.js';
import { getJwtSecret } from '../../config/env.js';
import { MAX_BUFFERED_UPLOAD_SIZE_BYTES, MAX_UPLOAD_FILE_SIZE_BYTES, validateLongreadFileMetadata } from '../upload/public.js';
import { LONGREAD_SCHEMA_VERSION } from './longread-blocks.js';
import { anchoredChapterSchema, longreadSettingsSchema, MAX_CHAPTERS } from './longreads.schemas.js';

const magic = Buffer.from('LMS-LR\r\n');
const prefixSize = magic.length + 4;
const signatureSize = 32;
const maxManifestBytes = 8 * 1024 * 1024;
export const MAX_EXCHANGE_BYTES = 256 * 1024 * 1024;

const fileSchema = z.object({
  id: z.string(),
  kind: z.enum(['material', 'questionImage']),
  fileName: z.string().min(1).max(255),
  mimeType: z.string().min(1).max(127),
  sizeBytes: z.number().int().min(1).max(MAX_UPLOAD_FILE_SIZE_BYTES),
}).strict();
export type ExchangeFile = z.infer<typeof fileSchema>;

const testSchema = frozenAssessmentQuestionSchema.shape.assessment.extend({
  questions: z.array(frozenAssessmentQuestionSchema.omit({ assessment: true })).max(5000),
});

export const exchangeContentSchema = z.object({
  title: z.string().trim().min(1).max(200),
  schemaVersion: z.literal(LONGREAD_SCHEMA_VERSION),
  settings: longreadSettingsSchema,
  chapters: z.array(anchoredChapterSchema.extend({ id: z.guid() })).min(1).max(MAX_CHAPTERS),
  tests: z.array(testSchema).max(5000),
}).strict();

const manifestSchema = z.object({
  format: z.literal('lms-longread'),
  version: z.literal(1),
  content: exchangeContentSchema,
  files: z.array(fileSchema).max(10_000),
}).strict();

export type ExchangeContent = z.infer<typeof exchangeContentSchema>;
export type ExchangeManifest = z.infer<typeof manifestSchema>;
export type ReadExchangeFile = (file: ExchangeFile) => Promise<Buffer>;

const descriptions = {
  invalidFile: 'The longread file is damaged or has an unsupported format or attachment',
  foreignFile: 'The file was changed or was exported by another platform installation',
  tooLarge: 'The longread exchange package exceeds the allowed size',
  fileUnavailable: 'A referenced file is unavailable or has not passed scanning',
  invalidContent: 'The longread contains invalid content or an unavailable question',
  invalidCode: 'The exchange code is invalid, expired or already used',
} as const;

export function exchangeError(reason: keyof typeof descriptions): HttpException {
  const message = descriptions[reason];
  const response = { message, error: { code: reason === 'tooLarge' ? 'HTTP_ERROR' : 'BAD_REQUEST', message, details: [{ code: reason, message }] } };
  return reason === 'tooLarge' ? new PayloadTooLargeException(response) : new BadRequestException(response);
}

function signature() {
  const key = createHmac('sha256', getJwtSecret()).update('lms-longread-exchange/v1').digest();
  return createHmac('sha256', key);
}

export function validateExchangeManifest(value: unknown): ExchangeManifest {
  const parsed = manifestSchema.safeParse(value);
  if (!parsed.success) throw exchangeError('invalidFile');
  const ids = new Set<string>();
  for (const file of parsed.data.files) {
    if (ids.has(file.id)) throw exchangeError('invalidFile');
    ids.add(file.id);
    try {
      validateLongreadFileMetadata(file.fileName, file.mimeType, file.sizeBytes);
    } catch {
      throw exchangeError('invalidFile');
    }
    if (file.kind === 'material') {
      if (!z.guid().safeParse(file.id).success) throw exchangeError('invalidFile');
    } else {
      const extension = file.id.split('.').at(-1) as keyof typeof assessmentImageTypes;
      if (!assessmentImageIdSchema.safeParse(file.id).success || file.mimeType !== assessmentImageTypes[extension] ||
        file.fileName !== file.id || file.sizeBytes > MAX_BUFFERED_UPLOAD_SIZE_BYTES) throw exchangeError('invalidFile');
    }
  }
  return parsed.data;
}

export function exchangeHeader(manifest: ExchangeManifest) {
  const metadata = Buffer.from(JSON.stringify(manifest));
  const length = prefixSize + metadata.length + signatureSize + manifest.files.reduce((total, file) => total + file.sizeBytes, 0);
  if (metadata.length > maxManifestBytes || length > MAX_EXCHANGE_BYTES) throw exchangeError('tooLarge');
  const size = Buffer.alloc(4);
  size.writeUInt32BE(metadata.length);
  return { header: Buffer.concat([magic, size, metadata]), length };
}

/** Fixed prefix, JSON manifest, raw files in manifest order, then HMAC-SHA256 over all preceding bytes. */
export async function writeExchangeFile(path: string, manifest: ExchangeManifest, readFile: ReadExchangeFile) {
  const { header, length } = exchangeHeader(manifest);
  const mac = signature().update(header);
  async function* chunks() {
    yield header;
    for (const file of manifest.files) {
      const bytes = await readFile(file);
      if (bytes.length !== file.sizeBytes) throw exchangeError('fileUnavailable');
      mac.update(bytes);
      yield bytes;
    }
    yield mac.digest();
  }
  await pipeline(Readable.from(chunks()), createWriteStream(path, { flags: 'wx', mode: 0o600 }));
  return length;
}

export async function withExchangeFile<T>(path: string, load: (manifest: ExchangeManifest, readFile: ReadExchangeFile) => Promise<T>) {
  const handle = await open(path, 'r');
  try {
    const { size } = await handle.stat();
    if (size > MAX_EXCHANGE_BYTES) throw exchangeError('tooLarge');
    if (size <= prefixSize + signatureSize) throw exchangeError('invalidFile');
    const read = async (position: number, length: number) => {
      const buffer = Buffer.allocUnsafe(length);
      let offset = 0;
      while (offset < length) {
        const { bytesRead } = await handle.read(buffer, offset, length - offset, position + offset);
        if (!bytesRead) throw exchangeError('invalidFile');
        offset += bytesRead;
      }
      return buffer;
    };
    const prefix = await read(0, prefixSize);
    if (!magic.equals(prefix.subarray(0, magic.length))) throw exchangeError('invalidFile');
    const metadataLength = prefix.readUInt32BE(magic.length);
    const bodyEnd = size - signatureSize;
    if (!metadataLength || metadataLength > maxManifestBytes || prefixSize + metadataLength > bodyEnd) throw exchangeError('invalidFile');

    const mac = signature();
    for await (const chunk of handle.createReadStream({ start: 0, end: bodyEnd - 1, autoClose: false })) mac.update(chunk as Buffer);
    if (!timingSafeEqual(mac.digest(), await read(bodyEnd, signatureSize))) throw exchangeError('foreignFile');

    let value: unknown;
    try {
      value = JSON.parse((await read(prefixSize, metadataLength)).toString('utf8'));
    } catch {
      throw exchangeError('invalidFile');
    }
    const manifest = validateExchangeManifest(value);
    let offset = prefixSize + metadataLength;
    const offsets = new Map(manifest.files.map((file) => {
      const position = offset;
      offset += file.sizeBytes;
      return [file.id, position];
    }));
    if (offset !== bodyEnd) throw exchangeError('invalidFile');
    return await load(manifest, (file) => read(offsets.get(file.id)!, file.sizeBytes));
  } finally {
    await handle.close();
  }
}
