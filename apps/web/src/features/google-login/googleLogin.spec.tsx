// @vitest-environment jsdom
import '../../i18n/index.js';

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LoginPage } from '../../app/LoginPage.js';
import { getGoogleClient, googleLogin } from '../../shared/api/googleLogin.js';
import { startGoogleSignIn, takeGoogleReturn } from './googleRedirect.js';

vi.mock('../../shared/api/googleLogin.js', () => ({ getGoogleClient: vi.fn(), googleLogin: vi.fn() }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const assign = vi.fn<(url: string) => void>();
const realLocation = window.location;

function stubLocation(hash = '') {
  Object.defineProperty(window, 'location', { configurable: true, value: { origin: 'https://lms.example', pathname: '/login', search: '', hash, assign } });
}

/** Goes to Google and returns the question that was sent there. */
function leave() {
  stubLocation();
  startGoogleSignIn('id.apps.googleusercontent.com', 'acme');
  return new URL(assign.mock.calls.at(-1)![0]).searchParams;
}

let root: Root | null = null;
const page = () => document.body.textContent ?? '';
const button = () => [...document.querySelectorAll('button')].find((item) => item.textContent?.includes('Google'));

async function open() {
  const host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  await act(async () => root!.render(
    <MemoryRouter initialEntries={['/login']}>
      <Routes>
        <Route element={<LoginPage />} path="/login" />
        <Route element={<p>signed in</p>} path="/learn" />
      </Routes>
    </MemoryRouter>,
  ));
}

async function type(value: string) {
  const input = document.querySelector<HTMLInputElement>('input[name="organizationId"]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => new Promise((resolve) => setTimeout(resolve, 600)));
}

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
  vi.clearAllMocks();
  sessionStorage.clear();
  Object.defineProperty(window, 'location', { configurable: true, value: realLocation });
});

describe('Sign-in with Google', () => {
  it('takes an answer only for its own question, and only once', () => {
    const sent = leave();
    expect(sent.get('redirect_uri')).toBe('https://lms.example/login');
    stubLocation(`#id_token=abc&state=${sent.get('state')}`);
    expect(takeGoogleReturn()).toEqual({ idToken: 'abc', nonce: sent.get('nonce'), organizationId: 'acme' });
    expect(takeGoogleReturn()).toBeNull();
    leave();
    stubLocation('#id_token=abc&state=other');
    expect(takeGoogleReturn()).toBeNull();
  });

  it('offers the button only where the organization turned it on', async () => {
    vi.mocked(getGoogleClient).mockImplementation(async (name) => ({ clientId: name === 'acme' ? 'id.apps.googleusercontent.com' : null }));
    await open();
    await type('other');
    expect(getGoogleClient).toHaveBeenCalledWith('other');
    expect(button()).toBeUndefined();
    await type('acme');
    expect(button()).toBeTruthy();
  });

  it('signs in with what Google sent back', async () => {
    const sent = leave();
    vi.mocked(getGoogleClient).mockResolvedValue({ clientId: null });
    vi.mocked(googleLogin).mockResolvedValue({ accessToken: 't', tokenType: 'Bearer', user: { roles: ['learner'] } } as never);
    stubLocation(`#id_token=abc&state=${sent.get('state')}`);
    await open();
    expect(page()).toContain('signed in');
    expect(googleLogin).toHaveBeenCalledWith({ idToken: 'abc', nonce: sent.get('nonce'), organizationId: 'acme' });
  });
});
