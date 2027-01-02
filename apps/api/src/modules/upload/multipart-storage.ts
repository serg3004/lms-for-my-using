import { ServiceUnavailableException } from '@nestjs/common';
import { AbortMultipartUploadCommand, CompleteMultipartUploadCommand, CreateMultipartUploadCommand, HeadObjectCommand, ListMultipartUploadsCommand, UploadPartCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { ObjectStorage } from './object-storage.js';

type CompletedPart = { partNumber: number; etag: string };

/** Files too large for one request: the browser sends them to the storage part by part. */
export class MultipartStorage extends ObjectStorage {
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
}
