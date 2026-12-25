import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { AbortMultipartUploadCommand, CompleteMultipartUploadCommand, CopyObjectCommand, CreateMultipartUploadCommand, DeleteObjectCommand, GetObjectCommand, HeadBucketCommand, HeadObjectCommand, ListMultipartUploadsCommand, ListObjectsV2Command, PutObjectCommand, S3Client, UploadPartCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { s3Duration, s3Errors } from '../../common/observability/metrics.js';

export type UploadResult = {
  objectKey: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
};

export type CompletedPart = { partNumber: number; etag: string };

@Injectable()
export class UploadService {
  private readonly s3: S3Client | null;
  private readonly downloadS3: S3Client | null;
  private readonly bucket: string | undefined;

  constructor() {
    const endpoint = process.env['S3_ENDPOINT'];
    const bucket = process.env['S3_BUCKET'];
    const accessKeyId = process.env['S3_ACCESS_KEY_ID'];
    const secretAccessKey = process.env['S3_SECRET_ACCESS_KEY'];
    const region = process.env['S3_REGION'] ?? 'auto';
    const forcePathStyle = process.env['S3_FORCE_PATH_STYLE'] === 'true';

    if (endpoint && bucket && accessKeyId && secretAccessKey) {
      if (!process.env['S3_FILE_ORIGIN'] && /\.internal(:\d+)?(\/|$)/.test(endpoint)) {
        new Logger(UploadService.name).warn('S3_ENDPOINT is an internal address and S3_FILE_ORIGIN is not set: signed picture links will not open in the browser');
      }
      const clientOptions = {
        region,
        credentials: { accessKeyId, secretAccessKey },
        forcePathStyle,
      };
      this.s3 = new S3Client({ endpoint, ...clientOptions });
      this.downloadS3 = new S3Client({
        endpoint: process.env['S3_FILE_ORIGIN'] ?? endpoint,
        ...clientOptions,
        // Preserve the dedicated origin hostname instead of rewriting it to bucket.origin.
        forcePathStyle: process.env['S3_FILE_ORIGIN'] ? true : forcePathStyle,
      });
      this.addMetricsMiddleware(this.s3);
      this.addMetricsMiddleware(this.downloadS3);
      this.bucket = bucket;
    } else {
      this.s3 = null;
      this.downloadS3 = null;
    }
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

  async uploadMaterialFile(
    file: Express.Multer.File,
    organizationId: string,
    materialId: string,
  ): Promise<UploadResult> {
    if (!this.s3 || !this.bucket) {
      throw new ServiceUnavailableException('File storage is not configured');
    }

    const key = this.createQuarantineObjectKey(organizationId, materialId);

    await this.s3.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: file.buffer,
        ContentType: file.mimetype,
        ContentLength: file.size,
      }),
    );

    return {
      objectKey: key,
      fileName: file.originalname,
      mimeType: file.mimetype,
      sizeBytes: file.size,
    };
  }

  createMaterialObjectKey(organizationId: string, materialId: string): string {
    return `organizations/${organizationId}/materials/${materialId}/${randomUUID()}`;
  }

  async uploadChecklistItemPhoto(
    file: Express.Multer.File,
    organizationId: string,
    instanceId: string,
    itemId: string,
  ): Promise<UploadResult> {
    if (!this.s3 || !this.bucket) {
      throw new ServiceUnavailableException('File storage is not configured');
    }

    const key = `organizations/${organizationId}/checklist-photos/${instanceId}/${itemId}/${randomUUID()}`;

    await this.s3.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: file.buffer,
        ContentType: file.mimetype,
        ContentLength: file.size,
      }),
    );

    return {
      objectKey: key,
      fileName: file.originalname,
      mimeType: file.mimetype,
      sizeBytes: file.size,
    };
  }

  async uploadAssessmentImage(file: Express.Multer.File, organizationId: string, extension: string): Promise<string> {
    if (!this.s3 || !this.bucket) throw new ServiceUnavailableException('File storage is not configured');
    const id = `${randomUUID()}.${extension}`;
    await this.s3.send(new PutObjectCommand({
      Bucket: this.bucket,
      Key: `organizations/${organizationId}/assessment-images/${id}`,
      Body: file.buffer,
      ContentType: file.mimetype,
      ContentLength: file.size,
    }));
    return id;
  }

  async listAssessmentImages(organizationId: string, cursor?: string) {
    if (!this.s3 || !this.bucket) throw new ServiceUnavailableException('File storage is not configured');
    const prefix = `organizations/${organizationId}/assessment-images/`;
    const page = await this.s3.send(new ListObjectsV2Command({
      Bucket: this.bucket, Prefix: prefix, ContinuationToken: cursor, MaxKeys: 24,
    }));
    return {
      ids: (page.Contents ?? []).flatMap(({ Key }) => Key?.startsWith(prefix) ? [Key.slice(prefix.length)] : []),
      nextCursor: page.NextContinuationToken ?? null,
    };
  }

  async uploadChecklistCover(
    file: Express.Multer.File,
    organizationId: string,
    checklistId: string,
  ): Promise<UploadResult> {
    const { s3, bucket } = this.requireStorage();
    const key = `organizations/${organizationId}/checklist-covers/${checklistId}/${randomUUID()}`;
    await s3.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: file.buffer, ContentType: file.mimetype, ContentLength: file.size }));
    return { objectKey: key, fileName: file.originalname, mimeType: file.mimetype, sizeBytes: file.size };
  }

  /** Stage 28.4: the own picture of a course card (tenant/course-scoped key `course-covers/`). */
  async uploadCourseCover(file: Express.Multer.File, organizationId: string, courseId: string): Promise<UploadResult> {
    const { s3, bucket } = this.requireStorage();
    const key = `organizations/${organizationId}/course-covers/${courseId}/${randomUUID()}`;
    await s3.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: file.buffer, ContentType: file.mimetype, ContentLength: file.size }));
    return { objectKey: key, fileName: file.originalname, mimeType: file.mimetype, sizeBytes: file.size };
  }

  /** PR 421: an extra picture of a checklist (tenant/checklist-scoped key `checklist-photos/`). */
  async uploadChecklistSheetPhoto(file: Express.Multer.File, organizationId: string, checklistId: string): Promise<UploadResult> {
    const { s3, bucket } = this.requireStorage();
    const key = `organizations/${organizationId}/checklist-photos/${checklistId}/${randomUUID()}`;
    await s3.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: file.buffer, ContentType: file.mimetype, ContentLength: file.size }));
    return { objectKey: key, fileName: file.originalname, mimeType: file.mimetype, sizeBytes: file.size };
  }

  /** PR 509: a voice recording of a comment of a check (tenant/check-scoped key `checklist-voice/`); `mimeType` is the plain type from `validateVoiceNoteFile`. */
  async uploadChecklistVoiceNote(file: Express.Multer.File, mimeType: string, organizationId: string, instanceId: string): Promise<UploadResult> {
    const { s3, bucket } = this.requireStorage();
    const key = `organizations/${organizationId}/checklist-voice/${instanceId}/${randomUUID()}`;
    await s3.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: file.buffer, ContentType: mimeType, ContentLength: file.size }));
    return { objectKey: key, fileName: 'voice', mimeType, sizeBytes: file.size };
  }

  async uploadOrganizationLogo(file: Express.Multer.File, organizationId: string): Promise<string> {
    if (!this.s3 || !this.bucket) {
      throw new ServiceUnavailableException('File storage is not configured');
    }

    const key = `organizations/${organizationId}/branding/${randomUUID()}`;

    await this.s3.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: file.buffer,
        ContentType: file.mimetype,
        ContentLength: file.size,
      }),
    );

    return key;
  }

  /** Background picture of the start pages (sign-in, activation, badge); tenant-scoped key, read back through a short-lived address. */
  async uploadOrganizationBackground(file: Express.Multer.File, organizationId: string): Promise<string> {
    if (!this.s3 || !this.bucket) {
      throw new ServiceUnavailableException('File storage is not configured');
    }

    const key = `organizations/${organizationId}/start-backgrounds/${randomUUID()}`;

    await this.s3.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: file.buffer,
        ContentType: file.mimetype,
        ContentLength: file.size,
      }),
    );

    return key;
  }

  /** PR 496: one processed variant of a person's photo, stored under a tenant/user-scoped key; keys never leave the server, pictures are read through `GET /users/:id/photo`. */
  async uploadUserPhoto(bytes: Buffer, mimeType: string, organizationId: string, userId: string, variant: 'full' | 'thumb'): Promise<string> {
    if (!this.s3 || !this.bucket) {
      throw new ServiceUnavailableException('File storage is not configured');
    }

    const key = `organizations/${organizationId}/users/${userId}/photo/${variant}-${randomUUID()}`;

    await this.s3.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: bytes,
        ContentType: mimeType,
        ContentLength: bytes.length,
      }),
    );

    return key;
  }

  /** Presigned GET URL for inline display (e.g. <img src>) — sets the real content type, no attachment disposition. */
  async getInlinePresignedUrl(key: string, mimeType: string, expiresIn = 300): Promise<string> {
    if (!this.downloadS3 || !this.bucket) {
      throw new ServiceUnavailableException('File storage is not configured');
    }

    const safeTtl = Math.min(Math.max(expiresIn, 1), 300);
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ResponseContentType: mimeType,
    });
    return getSignedUrl(this.downloadS3, command, { expiresIn: safeTtl });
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

  createQuarantineObjectKey(organizationId: string, materialId: string): string {
    return `quarantine/organizations/${organizationId}/materials/${materialId}/${randomUUID()}`;
  }

  async createMultipartUpload(key: string, mimeType: string): Promise<string> {
    const { s3, bucket } = this.requireStorage();
    const result = await s3.send(new CreateMultipartUploadCommand({ Bucket: bucket, Key: key, ContentType: mimeType }));
    if (!result.UploadId) throw new ServiceUnavailableException('Storage did not return a multipart upload ID');
    return result.UploadId;
  }

  async getMultipartPartUrl(key: string, uploadId: string, partNumber: number, expiresIn = 900): Promise<string> {
    // PR 634: the browser PUTs the part itself, so the link must be signed for the address the browser can open (S3_FILE_ORIGIN when set),
    // exactly like a download link. Signed for the internal S3_ENDPOINT it never opened from a browser on Railway: files over 8 MiB (video) failed.
    const { bucket } = this.requireStorage();
    const command = new UploadPartCommand({ Bucket: bucket, Key: key, UploadId: uploadId, PartNumber: partNumber });
    return getSignedUrl(this.downloadS3!, command, { expiresIn: Math.min(Math.max(expiresIn, 1), 900) });
  }

  async completeMultipartUpload(key: string, uploadId: string, parts: CompletedPart[]): Promise<number> {
    const { s3, bucket } = this.requireStorage();
    try {
      await s3.send(new CompleteMultipartUploadCommand({
        Bucket: bucket,
        Key: key,
        UploadId: uploadId,
        MultipartUpload: { Parts: parts.map(({ partNumber, etag }) => ({ PartNumber: partNumber, ETag: etag })) },
      }));
    } catch (error) {
      // A previous completion may have reached S3 before the API response/DB update
      // failed. HeadObject makes that retry idempotent; otherwise preserve the S3 error.
      try {
        await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
      } catch {
        throw error;
      }
    }
    const object = await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
    return object.ContentLength ?? -1;
  }

  async abortMultipartUpload(key: string, uploadId: string): Promise<void> {
    const { s3, bucket } = this.requireStorage();
    await s3.send(new AbortMultipartUploadCommand({ Bucket: bucket, Key: key, UploadId: uploadId }));
  }

  async listMultipartUploads(prefix = 'quarantine/organizations/') {
    const { s3, bucket } = this.requireStorage();
    const uploads: Array<{ key: string; uploadId: string; initiatedAt: Date }> = [];
    let keyMarker: string | undefined;
    let uploadIdMarker: string | undefined;
    do {
      const page = await s3.send(new ListMultipartUploadsCommand({ Bucket: bucket, Prefix: prefix, KeyMarker: keyMarker, UploadIdMarker: uploadIdMarker }));
      for (const upload of page.Uploads ?? []) {
        if (upload.Key && upload.UploadId && upload.Initiated) uploads.push({ key: upload.Key, uploadId: upload.UploadId, initiatedAt: upload.Initiated });
      }
      keyMarker = page.IsTruncated ? page.NextKeyMarker : undefined;
      uploadIdMarker = page.IsTruncated ? page.NextUploadIdMarker : undefined;
    } while (keyMarker);
    return uploads;
  }

  /** PR 355 follow-up: a copied checklist gets its own object, so replacing or removing one cover never touches the other. */
  async copyChecklistCover(sourceKey: string, organizationId: string, checklistId: string): Promise<string> {
    const { s3, bucket } = this.requireStorage();
    const key = `organizations/${organizationId}/checklist-covers/${checklistId}/${randomUUID()}`;
    await s3.send(new CopyObjectCommand({
      Bucket: bucket,
      Key: key,
      CopySource: `${bucket}/${encodeURIComponent(sourceKey).replace(/%2F/g, '/')}`,
    }));
    return key;
  }

  /** PR 421: a copied checklist gets its own object for every extra picture. */
  async copyChecklistSheetPhoto(sourceKey: string, organizationId: string, checklistId: string): Promise<string> {
    const { s3, bucket } = this.requireStorage();
    const key = `organizations/${organizationId}/checklist-photos/${checklistId}/${randomUUID()}`;
    await s3.send(new CopyObjectCommand({
      Bucket: bucket,
      Key: key,
      CopySource: `${bucket}/${encodeURIComponent(sourceKey).replace(/%2F/g, '/')}`,
    }));
    return key;
  }

  private requireStorage(): { s3: S3Client; bucket: string } {
    if (!this.s3 || !this.bucket) throw new ServiceUnavailableException('File storage is not configured');
    return { s3: this.s3, bucket: this.bucket };
  }

  async promoteQuarantinedObject(quarantineKey: string, organizationId: string, materialId: string): Promise<string> {
    if (!this.s3 || !this.bucket) throw new ServiceUnavailableException('File storage is not configured');
    const objectKey = this.createMaterialObjectKey(organizationId, materialId);
    await this.s3.send(new CopyObjectCommand({
      Bucket: this.bucket,
      Key: objectKey,
      CopySource: `${this.bucket}/${encodeURIComponent(quarantineKey).replace(/%2F/g, '/')}`,
    }));
    await this.deleteObject(quarantineKey);
    return objectKey;
  }

  async getPresignedUrl(key: string, fileName: string, expiresIn: number): Promise<string> {
    if (!this.downloadS3 || !this.bucket) {
      throw new ServiceUnavailableException('File storage is not configured');
    }

    const safeTtl = Math.min(Math.max(expiresIn, 1), 300);
    const fallbackName = fileName.replace(/[\r\n"\\]/g, '_') || 'download';
    const encodedName = encodeURIComponent(fileName || 'download').replace(/['()*]/g, (value) =>
      `%${value.charCodeAt(0).toString(16).toUpperCase()}`,
    );
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ResponseContentDisposition: `attachment; filename="${fallbackName}"; filename*=UTF-8''${encodedName}`,
      ResponseContentType: 'application/octet-stream',
    });
    return getSignedUrl(this.downloadS3, command, { expiresIn: safeTtl });
  }

  async listObjects(prefix: string): Promise<Array<{ key: string; lastModified: Date }>> {
    if (!this.s3 || !this.bucket) throw new ServiceUnavailableException('File storage is not configured');
    const objects: Array<{ key: string; lastModified: Date }> = [];
    let continuationToken: string | undefined;
    do {
      const page = await this.s3.send(new ListObjectsV2Command({
        Bucket: this.bucket,
        Prefix: prefix,
        ContinuationToken: continuationToken,
      }));
      for (const object of page.Contents ?? []) {
        if (object.Key && object.LastModified) objects.push({ key: object.Key, lastModified: object.LastModified });
      }
      continuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (continuationToken);
    return objects;
  }

  async deleteObject(key: string): Promise<void> {
    if (!this.s3 || !this.bucket) {
      throw new ServiceUnavailableException('File storage is not configured');
    }
    await this.s3.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }
}
