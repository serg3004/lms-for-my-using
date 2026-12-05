// PR 626: a picture goes through the real storage as the browser meets it.
// Needs a running MinIO (CI starts it). The API reaches the storage by S3_ENDPOINT (the "internal" address); the browser gets a signed link
// on S3_FILE_ORIGIN (the "public" address). Here the two are the same MinIO under two different host names, so the signature is checked
// against a host that differs from the one the API used, exactly as on Railway.
// Usage (after `pnpm --filter @lms/api build`): node scripts/storage-minio-check.mjs
import { CreateBucketCommand, S3Client } from '@aws-sdk/client-s3';

const env = {
  S3_ENDPOINT: process.env.S3_ENDPOINT ?? 'http://127.0.0.1:9000',
  S3_FILE_ORIGIN: process.env.S3_FILE_ORIGIN ?? 'http://localhost:9000',
  S3_BUCKET: process.env.S3_BUCKET ?? 'lms-check',
  S3_ACCESS_KEY_ID: process.env.S3_ACCESS_KEY_ID ?? 'minioadmin',
  S3_SECRET_ACCESS_KEY: process.env.S3_SECRET_ACCESS_KEY ?? 'minioadmin',
  S3_REGION: process.env.S3_REGION ?? 'auto',
  S3_FORCE_PATH_STYLE: 'true',
};
Object.assign(process.env, env);

const { UploadService } = await import('../dist/modules/upload/upload.service.js');

const admin = new S3Client({ endpoint: env.S3_ENDPOINT, region: env.S3_REGION, forcePathStyle: true, credentials: { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY } });
await admin.send(new CreateBucketCommand({ Bucket: env.S3_BUCKET })).catch((error) => { if (!/BucketAlready/.test(String(error?.name))) throw error; });

// A one-pixel PNG.
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==', 'base64');
const service = new UploadService();
const organizationId = '10000000-0000-4000-8000-000000000001';
const rows = [];
const check = (name, ok, detail = '') => { rows.push(ok); console.log(`${ok ? 'OK  ' : 'FAIL'} ${name}${ok ? '' : `: ${detail}`}`); };

const id = await service.uploadAssessmentImage({ buffer: png, size: png.length, mimetype: 'image/png', originalname: 'check.png' }, organizationId, 'png');
check('the picture is saved through the internal address', /\.png$/.test(id), id);

const url = await service.getInlinePresignedUrl(`organizations/${organizationId}/assessment-images/${id}`, 'image/png');
check('the signed link points to the public address, not to the internal one', url.startsWith(env.S3_FILE_ORIGIN), url.split('?')[0]);

const response = await fetch(url);
const bytes = Buffer.from(await response.arrayBuffer());
check('the browser opens the signed link (HTTP 200)', response.status === 200, `HTTP ${response.status} ${bytes.toString('utf8').slice(0, 200)}`);
check('the link serves an image with the right type', response.headers.get('content-type') === 'image/png', String(response.headers.get('content-type')));
check('the bytes are the uploaded ones', bytes.equals(png), `${bytes.length} bytes`);

const content = await service.getObjectBytes(`organizations/${organizationId}/assessment-images/${id}`, 1024 * 1024);
check('the API reads the picture back for the image editor', Buffer.isBuffer(content) && content.equals(png));

const { ids } = await service.listAssessmentImages(organizationId);
check('the picture is in the list of uploaded ones', ids.includes(id), JSON.stringify(ids));

const failed = rows.filter((ok) => !ok).length;
console.log(`\n${rows.length - failed} of ${rows.length} checks passed.`);
process.exit(failed === 0 ? 0 : 1);
