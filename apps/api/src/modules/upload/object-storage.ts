import { Logger, ServiceUnavailableException } from '@nestjs/common';
import { CopyObjectCommand, DeleteObjectCommand, GetObjectCommand, HeadBucketCommand, HeadObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Readable } from 'node:stream';
import { s3Duration, s3Errors } from '../../common/observability/metrics.js';

type Clients = { s3: S3Client; downloadS3: S3Client; bucket: string };

/** The client for the API process and the one whose links the browser opens; null when the storage is not configured. */
function connect(meter: (client: S3Client) => void): Clients | null {
  const endpoint = process.env['S3_ENDPOINT'];
  const bucket = process.env['S3_BUCKET'];
  const accessKeyId = process.env['S3_ACCESS_KEY_ID'];
  const secretAccessKey = process.env['S3_SECRET_ACCESS_KEY'];
  const region = process.env['S3_REGION'] ?? 'auto';
  const forcePathStyle = process.env['S3_FORCE_PATH_STYLE'] === 'true';
  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) return null;

  if (!process.env['S3_FILE_ORIGIN'] && /\.internal(:\d+)?(\/|$)/.test(endpoint)) {
    new Logger('UploadService').warn('S3_ENDPOINT is an internal address and S3_FILE_ORIGIN is not set: signed picture links will not open in the browser');
  }
  const clientOptions = {
    region,
    credentials: { accessKeyId, secretAccessKey },
    forcePathStyle,
  };
  const s3 = new S3Client({ endpoint, ...clientOptions });
  const downloadS3 = new S3Client({
    endpoint: process.env['S3_FILE_ORIGIN'] ?? endpoint,
    ...clientOptions,
    // Preserve the dedicated origin hostname instead of rewriting it to bucket.origin.
    forcePathStyle: process.env['S3_FILE_ORIGIN'] ? true : forcePathStyle,
  });
  meter(s3);
  meter(downloadS3);
  return { s3, downloadS3, bucket };
}

/** Reading, signing, copying, listing and removing stored objects. */
export class ObjectStorage {
  protected readonly s3: S3Client | null;
  protected readonly downloadS3: S3Client | null;
  protected readonly bucket: string | undefined;

  constructor() {
    const clients = connect((client) => this.addMetricsMiddleware(client));
    this.s3 = clients?.s3 ?? null;
    this.downloadS3 = clients?.downloadS3 ?? null;
    this.bucket = clients?.bucket;
  }

  private addMetricsMiddleware(client: S3Client): void {
    client.middlewareStack.add(
      (next, context) => async (args) => {
        const operation = context.commandName?.replace(/Command$/, '') || 'Unknown';
        const end = s3Duration.startTimer({ operation });
        try {
          const result = await next(args);
          end({ outcome: 'success' });
          return result;
        } catch (error) {
          end({ outcome: 'error' });
          s3Errors.inc({ operation });
          throw error;
        }
      },
      { step: 'initialize', name: 'lmsMetrics', priority: 'high' },
    );
  }

  isConfigured(): boolean {
    return this.s3 !== null;
  }

  async checkReadiness(): Promise<'ok' | 'disabled'> {
    if (!this.s3 || !this.bucket) return 'disabled';
    await this.s3.send(new HeadBucketCommand({ Bucket: this.bucket }));
    return 'ok';
  }

  protected requireStorage(): { s3: S3Client; bucket: string } {
    if (!this.s3 || !this.bucket) throw new ServiceUnavailableException('File storage is not configured');
    return { s3: this.s3, bucket: this.bucket };
  }

  private requireDownload(): { s3: S3Client; bucket: string } {
    if (!this.downloadS3 || !this.bucket) throw new ServiceUnavailableException('File storage is not configured');
    return { s3: this.downloadS3, bucket: this.bucket };
  }

  protected async put(key: string, body: Buffer, mimeType: string, length: number): Promise<void> {
    const { s3, bucket } = this.requireStorage();
    await s3.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: mimeType, ContentLength: length }));
  }

  /** Presigned GET URL for inline display (e.g. <img src>) — sets the real content type, no attachment disposition. */
  async getInlinePresignedUrl(key: string, mimeType: string, expiresIn = 300): Promise<string> {
    const { s3, bucket } = this.requireDownload();
    const safeTtl = Math.min(Math.max(expiresIn, 1), 300);
    const command = new GetObjectCommand({
      Bucket: bucket,
      Key: key,
      ResponseContentType: mimeType,
    });
    return getSignedUrl(s3, command, { expiresIn: safeTtl });
  }

  /** Reads an object into memory; null when it is missing or larger than `maxBytes` (used by the report PDF, which embeds photos). */
  async getObjectBytes(key: string, maxBytes: number): Promise<Buffer | null> {
    const { s3, bucket } = this.requireStorage();
    const object = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
    if (!object.Body || (object.ContentLength ?? 0) > maxBytes) return null;
    const bytes = await object.Body.transformToByteArray();
    return bytes.length > maxBytes ? null : Buffer.from(bytes);
  }

  /** Streams a verified object without buffering it in the API process. */
  async getObjectStream(key: string, size: number): Promise<Readable> {
    const { s3, bucket } = this.requireStorage();
    const { Body, ContentLength } = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
    if (Body instanceof Readable) {
      if (ContentLength === size) return Body;
      Body.destroy();
    }
    throw new ServiceUnavailableException('Storage returned an invalid object');
  }

  async getObjectSize(key: string): Promise<number | undefined> {
    const { s3, bucket } = this.requireStorage();
    const object = await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
    return object.ContentLength;
  }

  /** Only for bytes verified against an exchange signature and checked by the longread importer. */
  async putVerifiedExchangeObject(key: string, mimeType: string, bytes: Buffer): Promise<void> {
    const { s3, bucket } = this.requireStorage();
    await s3.send(new PutObjectCommand({
      Bucket: bucket, Key: key, Body: bytes, ContentType: mimeType, ContentLength: bytes.length,
    }));
  }

  /** Bounded content inspection after scanning; never buffers the entire multipart object. */
  async getObjectRange(key: string, start: number, end: number): Promise<Buffer> {
    if (end < start || end - start + 1 > 1024 * 1024) throw new Error('Invalid inspection range');
    const { s3, bucket } = this.requireStorage();
    const object = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key, Range: `bytes=${start}-${end}` }));
    if (!object.Body || (object.ContentLength ?? 0) > end - start + 1) throw new Error('Invalid inspection response');
    const bytes = await object.Body.transformToByteArray();
    if (bytes.length !== end - start + 1) throw new Error('Truncated inspection response');
    return Buffer.from(bytes);
  }

  /** A server-side copy of one stored object under a new key, so removing either never touches the other. */
  async copyObject(sourceKey: string, key: string): Promise<string> {
    const { s3, bucket } = this.requireStorage();
    await s3.send(new CopyObjectCommand({ Bucket: bucket, Key: key, CopySource: `${bucket}/${encodeURIComponent(sourceKey).replace(/%2F/g, '/')}` }));
    return key;
  }

  async getPresignedUrl(key: string, fileName: string, expiresIn: number): Promise<string> {
    const { s3, bucket } = this.requireDownload();
    const safeTtl = Math.min(Math.max(expiresIn, 1), 300);
    const fallbackName = fileName.replace(/[\r\n"\\]/g, '_') || 'download';
    const encodedName = encodeURIComponent(fileName || 'download').replace(/['()*]/g, (value) =>
      `%${value.charCodeAt(0).toString(16).toUpperCase()}`,
    );
    const command = new GetObjectCommand({
      Bucket: bucket,
      Key: key,
      ResponseContentDisposition: `attachment; filename="${fallbackName}"; filename*=UTF-8''${encodedName}`,
      ResponseContentType: 'application/octet-stream',
    });
    return getSignedUrl(s3, command, { expiresIn: safeTtl });
  }

  async listObjects(prefix: string): Promise<Array<{ key: string; lastModified: Date }>> {
    const { s3, bucket } = this.requireStorage();
    const objects: Array<{ key: string; lastModified: Date }> = [];
    let continuationToken: string | undefined;
    do {
      const page = await s3.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: continuationToken }));
      for (const object of page.Contents ?? []) {
        if (object.Key && object.LastModified) objects.push({ key: object.Key, lastModified: object.LastModified });
      }
      continuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (continuationToken);
    return objects;
  }

  async deleteObject(key: string): Promise<void> {
    const { s3, bucket } = this.requireStorage();
    await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
  }
}
