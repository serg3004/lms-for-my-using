import { jest } from '@jest/globals';
import { AiUnavailableError } from './ai.provider.js';
import { createAiProvider, OffAiProvider, TestAiProvider } from './ai.providers.js';

describe('AI providers (PR 560)', () => {
  it('chooses the "off" stub by default and says nothing is connected', async () => {
    for (const env of [{}, { AI_PROVIDER: 'off' }, { AI_PROVIDER: ' OFF ' }, { AI_PROVIDER: '' }]) {
      const provider = createAiProvider(env as NodeJS.ProcessEnv);
      expect(provider).toBeInstanceOf(OffAiProvider);
      expect(provider.configured).toBe(false);
      await expect(provider.run()).rejects.toBeInstanceOf(AiUnavailableError);
    }
  });

  it('gives the test provider outside production only, with a predictable answer', async () => {
    const provider = createAiProvider({ AI_PROVIDER: 'test', NODE_ENV: 'test' } as NodeJS.ProcessEnv);
    expect(provider).toBeInstanceOf(TestAiProvider);
    await expect(provider.run({ feature: 'translate', text: 'Привет', language: 'en' })).resolves.toEqual({ text: '[test:translate:en] Привет' });
    expect(() => createAiProvider({ AI_PROVIDER: 'test', NODE_ENV: 'production' } as NodeJS.ProcessEnv)).toThrow('not allowed in production');
  });

  it('refuses an unknown provider without echoing a long value or the key', () => {
    expect(() => createAiProvider({ AI_PROVIDER: 'x'.repeat(200), AI_API_KEY: 'secret-key' } as NodeJS.ProcessEnv)).toThrow(/^Unknown AI_PROVIDER "x{40}"$/);
  });
});

describe('Image animation adapter (PR 599)', () => {
  it('validates an animated WebP and sends only the normalized picture and action', async () => {
    const { default: sharp } = await import('sharp');
    const image = (await sharp({ create: { width: 4, height: 4, channels: 3, background: '#113355' } }).jpeg().toBuffer()).toString('base64');
    const pixels = Buffer.concat([Buffer.alloc(4 * 4 * 3), Buffer.alloc(4 * 4 * 3, 255)]);
    const animation = await sharp(pixels, { raw: { width: 4, height: 8, pageHeight: 4, channels: 3 } }).webp({ delay: [120, 120] }).toBuffer();
    const request = jest.spyOn(globalThis, 'fetch');
    try {
      request.mockResolvedValueOnce(new Response(new Uint8Array(animation), { headers: { 'content-type': 'image/webp' } }));
      const provider = createAiProvider({ AI_ANIMATION_ENDPOINT: 'https://adapter.example/animate', AI_ANIMATION_API_KEY: 'adapter-key' });
      const webp = await provider.animate!({ feature: 'image_animation', image, action: 'cry' });
      const spec = request.mock.calls[0]?.[1];
      expect(spec).toMatchObject({ method: 'POST', redirect: 'error', headers: { Authorization: 'Bearer adapter-key' } });
      expect(JSON.parse(String(spec?.body))).toEqual({ image: expect.any(String), imageType: 'image/jpeg', action: 'cry', maxDurationMs: 5000 });
      expect(await sharp(Buffer.from(webp, 'base64'), { animated: true }).metadata()).toMatchObject({ format: 'webp', pages: 2, loop: 0 });
      const slow = await sharp(pixels, { raw: { width: 4, height: 8, pageHeight: 4, channels: 3 } }).webp({ delay: [2501, 2500] }).toBuffer();
      request.mockResolvedValueOnce(new Response(new Uint8Array(slow), { headers: { 'content-type': 'image/webp' } }));
      await expect(provider.animate!({ feature: 'image_animation', image, action: 'cry' })).rejects.toThrow('Invalid animated WebP');
    } finally {
      request.mockRestore();
    }
  });
});
