import { createAnimationAdapter } from './ai-animation-provider.js';
import { AiUnavailableError, type AiProvider, type AiProviderRequest, type AiProviderResult } from './ai.provider.js';

/** The default: nothing is connected, nothing leaves the server. */
export class OffAiProvider implements AiProvider {
  readonly id = 'off';
  readonly configured = false;
  async run(): Promise<AiProviderResult> {
    throw new AiUnavailableError();
  }
}

/** A predictable answer without a network, for tests and local work. It is never chosen in production. */
export class TestAiProvider implements AiProvider {
  readonly id = 'test';
  readonly configured = true;
  async run(request: AiProviderRequest): Promise<AiProviderResult> {
    return { text: `[test:${request.feature}${request.language ? `:${request.language}` : ''}] ${request.text}` };
  }
}

/**
 * `AI_PROVIDER` is `off` (default) or `test`. No real provider is built in yet: choosing one, its price and the contract are
 * the owner's decision, and its key (`AI_API_KEY`) will be read only inside that provider, never logged.
 */
export function createAiProvider(env: NodeJS.ProcessEnv = process.env): AiProvider {
  const name = (env['AI_PROVIDER'] ?? 'off').trim().toLowerCase();
  if (name === 'test') {
    if (env['NODE_ENV'] === 'production') throw new Error('AI_PROVIDER=test is not allowed in production');
    return new TestAiProvider();
  }
  if (name === 'off' || name === '') {
    const endpoint = env['AI_ANIMATION_ENDPOINT']?.trim();
    if (!endpoint) return new OffAiProvider();
    return {
      id: 'animation-adapter', configured: false,
      run: () => Promise.reject(new AiUnavailableError()),
      animate: createAnimationAdapter(endpoint, env['AI_ANIMATION_API_KEY']),
    };
  }
  throw new Error(`Unknown AI_PROVIDER "${name.slice(0, 40)}"`);
}
