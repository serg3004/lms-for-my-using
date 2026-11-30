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
