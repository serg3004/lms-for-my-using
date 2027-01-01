import { BadRequestException } from '@nestjs/common';

export const ALLOWED_ITEM_PHOTO_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp']);

export type FileDownloadResponse = {
  set(headers: Record<string, string>): FileDownloadResponse;
  status(code: number): FileDownloadResponse;
  send(body?: Buffer): FileDownloadResponse;
};
/** PR 400: image bytes for `<img>` (PR 509: also a voice recording for `<audio>`); private cache, revalidated by ETag so an unchanged picture is a 304. */
export function sendPrivateImage(ifNoneMatch: string | undefined, response: FileDownloadResponse, file: { bytes: Buffer; mimeType: string; version: string | number }) {
  const etag = `"${file.version}"`;
  const headers = { 'Content-Type': file.mimeType, 'Cache-Control': 'private, no-cache', ETag: etag, 'X-Content-Type-Options': 'nosniff' };
  if (ifNoneMatch === etag) {
    response.set(headers).status(304).send();
    return;
  }
  response.set({ ...headers, 'Content-Length': String(file.bytes.length) }).send(file.bytes);
}

export type PdfDownloadResponse = {
  set(headers: Record<string, string>): PdfDownloadResponse;
  send(body: Buffer): PdfDownloadResponse;
};
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function assertUuid(id: string) {
  if (!UUID_PATTERN.test(id)) throw new BadRequestException('Invalid checklist id');
}
