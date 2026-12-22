// @vitest-environment jsdom
import '../../i18n/index.js';

import i18n from 'i18next';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiClientError } from '../../shared/apiClient.js';

const api = vi.hoisted(() => ({ loginWithCode: vi.fn() }));
vi.mock('../../shared/api/security.js', async (importOriginal) => ({ ...(await importOriginal<typeof import('../../shared/api/security.js')>()), loginWithCode: api.loginWithCode }));

import { LoginTwoFactorStep } from './LoginTwoFactorStep.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: ReturnType<typeof createRoot> | undefined;
let host: HTMLDivElement | undefined;
afterEach(() => { act(() => root?.unmount()); host?.remove(); vi.clearAllMocks(); });
beforeEach(async () => { await i18n.changeLanguage('ru'); api.loginWithCode.mockReset(); });

async function show(onSignedIn = vi.fn(), onBack = vi.fn()) {
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  await act(async () => root?.render(<LoginTwoFactorStep challenge={{ twoFactor: 'verify', challengeToken: 'challenge-1' }} onBack={onBack} onSignedIn={onSignedIn} />));
  return { onSignedIn, onBack };
}
function typeCode(value: string) {
  const field = document.querySelector<HTMLInputElement>('#twoFactorCode') as HTMLInputElement;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, value);
  act(() => { field.dispatchEvent(new Event('input', { bubbles: true })); });
}
const submit = async () => act(async () => { document.querySelector<HTMLFormElement>('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });

describe('second step of sign-in (stage 27.19)', () => {
  it('keeps the button off until a code is typed and signs in with the typed code', async () => {
    api.loginWithCode.mockResolvedValue({ user: { roles: ['admin'] } });
    const { onSignedIn } = await show();
    expect((document.querySelector('.login-form__submit') as HTMLButtonElement).disabled).toBe(true);
    typeCode(' 123456 ');
    await submit();
    expect(api.loginWithCode).toHaveBeenCalledWith('challenge-1', '123456');
    expect(onSignedIn).toHaveBeenCalledWith({ user: { roles: ['admin'] } });
  });

  it('shows a plain message for a wrong code and lets the person try again', async () => {
    api.loginWithCode.mockRejectedValue(new ApiClientError('bad', 401, { error: { code: 'AUTH_INVALID_CREDENTIALS', message: 'bad', details: [{ code: 'TWO_FACTOR_CODE_INVALID' }] } } as never));
    const { onSignedIn } = await show();
    typeCode('000000');
    await submit();
    expect(document.querySelector('[role="alert"]')?.textContent).toBe(i18n.t('twoFactor.codeInvalid'));
    expect(onSignedIn).not.toHaveBeenCalled();
    expect((document.querySelector('.login-form__submit') as HTMLButtonElement).disabled).toBe(false);
  });

  it('goes back to the password step', async () => {
    const { onBack } = await show();
    act(() => { (document.querySelector('.login-form__forgot') as HTMLButtonElement).click(); });
    expect(onBack).toHaveBeenCalled();
  });
});
