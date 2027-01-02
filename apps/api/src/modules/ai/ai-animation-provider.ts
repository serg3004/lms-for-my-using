import sharp from 'sharp';
import type { AiAnimationInput } from '@lms/shared/ai';

const MAX_BYTES = 4 * 1024 * 1024;
const MAX_PIXELS = 32 * 1024 * 1024;

export function createAnimationAdapter(endpoint: string, key?: string) {
  const url = new URL(endpoint);
  if (url.protocol !== 'https:' || url.username || url.password || url.hash || url.search) {
    throw new Error('AI_ANIMATION_ENDPOINT must be an HTTPS URL without credentials, query or fragment');
  }
  return async (input: AiAnimationInput): Promise<string> => {
    const source = sharp(Buffer.from(input.image, 'base64'), { limitInputPixels: 512 * 512 });
    if ((await source.metadata()).format !== 'jpeg') throw new Error('Invalid input image');
    const image = (await source.jpeg().toBuffer()).toString('base64');
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'image/webp', ...(key ? { Authorization: `Bearer ${key}` } : {}) },
      body: JSON.stringify({ image, imageType: 'image/jpeg', action: input.action, maxDurationMs: 5000 }),
      redirect: 'error',
      signal: AbortSignal.timeout(60_000),
    });
    if (response.status !== 200 || response.headers.get('content-type')?.split(';')[0]?.trim() !== 'image/webp' || !response.body) {
      await response.body?.cancel();
      throw new Error('Invalid animation response');
    }
    return cleanAnimation(await readLimited(response.body));
  };
}

/** The whole answer, cut off as soon as it passes the size limit. */
async function readLimited(body: NonNullable<Response['body']>): Promise<Buffer> {
  const chunks: Uint8Array[] = [];
  let length = 0;
  const reader = body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > MAX_BYTES) throw new Error('Animation exceeds the size limit');
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  return Buffer.concat(chunks);
}

/** A short looping WebP, rewritten so nothing but the frames is kept. */
async function cleanAnimation(bytes: Buffer): Promise<string> {
  const animation = sharp(bytes, { animated: true, limitInputPixels: MAX_PIXELS });
  const { format, pages, delay } = await animation.metadata();
  if (format !== 'webp' || !pages || pages < 2 || !delay || delay.length !== pages ||
    delay.some((ms) => ms < 20) || delay.reduce((sum, ms) => sum + ms, 0) > 5000) {
    throw new Error('Invalid animated WebP');
  }
  const clean = await animation.webp({ loop: 0, delay }).toBuffer();
  if (clean.byteLength > MAX_BYTES) throw new Error('Animation exceeds the size limit');
  return clean.toString('base64');
}
