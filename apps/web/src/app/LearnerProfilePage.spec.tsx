// @vitest-environment jsdom
import '../i18n/index.js';

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import i18n from 'i18next';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ getOwnProfile: vi.fn(), updateOwnProfile: vi.fn(), updateCurrentUserPreferences: vi.fn(), uploadOwnPhoto: vi.fn(), removeOwnPhoto: vi.fn(), listOwnSessions: vi.fn() }));
const apiRequest = vi.hoisted(() => vi.fn());
const session = vi.hoisted(() => ({ user: {} as Record<string, unknown> }));
vi.mock('../shared/api/auth.js', () => api);
vi.mock('../shared/apiClient.js', () => ({ apiRequest, apiDownloadRequest: vi.fn(), ApiClientError: class extends Error {} }));
vi.mock('../shared/session.js', () => {
  const value = () => ({ currentUser: session.user, status: 'authenticated', refreshUser: vi.fn() });
  return { useSession: value, useOptionalSession: value };
});
vi.mock('../features/badge/MyBadgeCard.js', () => ({ MyBadgeCard: () => null }));
vi.mock('../features/badge/CardViewsCard.js', () => ({ CardViewsCard: () => null }));
vi.mock('../features/two-factor/TwoFactorCard.js', () => ({ TwoFactorCard: () => <p>two-factor</p> }));
vi.mock('../shared/ChangePasswordForm.js', () => ({ ChangePasswordForm: () => <p>change-password</p> }));
vi.mock('../shared/MyDevicesCard.js', () => ({ MyDevicesCard: () => <p>my-devices</p> }));
vi.mock('../features/notification-channels/ChannelsCard.js', () => ({ ChannelsCard: () => <p>channels</p> }));

import { LearnerProfilePage } from './LearnerProfilePage.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement;
let root: Root;

const learner = { id: 'u1', organizationId: 'o1', email: 'ada@example.com', firstName: 'Ada', lastName: 'Lovelace', middleName: null, position: 'Learner', shift: null, phone: null, status: 'active', locale: 'ru', timezone: 'UTC', roles: ['learner'] };
const profile = { phone: null, locale: 'ru', timezone: 'Asia/Almaty', aboutMe: null, hasPhoto: false, version: 1, createdAt: '2025-03-01T00:00:00.000Z', department: { name: 'Склад', address: null } };

async function render() {
  await act(async () => { root.render(<MemoryRouter initialEntries={['/profile']}><LearnerProfilePage /></MemoryRouter>); });
  await act(async () => { await Promise.resolve(); });
}
const click = async (element: Element | null | undefined) => { await act(async () => { (element as HTMLElement).click(); }); };
const button = (text: string) => [...container.querySelectorAll('button')].find((item) => item.textContent?.startsWith(text));
const field = (id: string) => container.querySelector<HTMLInputElement>(`#own-profile-${id}`)!;

beforeEach(async () => {
  await i18n.changeLanguage('ru');
  session.user = learner;
  api.getOwnProfile.mockReset().mockResolvedValue(profile);
  api.updateOwnProfile.mockReset().mockResolvedValue({ ...profile, version: 2 });
  api.updateCurrentUserPreferences.mockReset().mockResolvedValue(learner);
  api.listOwnSessions.mockReset().mockResolvedValue([{ id: 's1' }, { id: 's2' }]);
  apiRequest.mockReset().mockResolvedValue({ items: [] });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(async () => { await act(async () => { root.unmount(); }); container.remove(); });

describe('LearnerProfilePage', () => {
  it('shows the card of the person and read-only names to a learner', async () => {
    await render();
    expect(container.querySelector('.pf-side h2')?.textContent).toBe('Lovelace Ada');
    expect(container.querySelector('.pf-side')?.textContent).toContain('Склад');
    expect(container.querySelector('.pf-side')?.textContent).toContain('из 30');
    expect(field('email').value).toBe('ada@example.com');
    expect(field('email').readOnly).toBe(true);
    expect(field('lastName').readOnly).toBe(true);
  });

  it('saves the chosen language and avatar colour with the one «Save»', async () => {
    await render();
    for (const locale of ['ru', 'en', 'kk', 'zh']) expect(container.querySelector(`button[value="${locale}"]`)).not.toBeNull();
    await click(container.querySelector('button[value="kk"]'));
    await click(container.querySelector('button[aria-label="Цвет 3"]'));
    await click(container.querySelector('.pf-form button[type="submit"]'));
    expect(api.updateCurrentUserPreferences).toHaveBeenCalledWith({ locale: 'kk', avatarColor: 2 });
  });

  it('lets an administrator change their own name and e-mail', async () => {
    session.user = { ...learner, roles: ['admin'] };
    await render();
    expect(field('lastName').readOnly).toBe(false);
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => { setter.call(field('lastName'), 'Byron'); field('lastName').dispatchEvent(new Event('input', { bubbles: true })); });
    await click(container.querySelector('.pf-form button[type="submit"]'));
    const call = apiRequest.mock.calls.find(([path]) => path === '/users/u1') as [string, { method: string; body: string }];
    expect(call[1].method).toBe('PATCH');
    expect(JSON.parse(call[1].body)).toMatchObject({ lastName: 'Byron', firstName: 'Ada', email: 'ada@example.com' });
    expect(JSON.parse(call[1].body)).not.toHaveProperty('position');
  });

  it('opens the other tabs and counts the sessions', async () => {
    await render();
    expect(button('Сессии')?.textContent).toBe('Сессии 2');
    await click(button('Безопасность'));
    expect(container.textContent).toContain('change-password');
    expect(container.textContent).toContain('two-factor');
    await click(button('Уведомления'));
    expect(container.textContent).toContain('channels');
    await click(button('Сессии'));
    expect(container.textContent).toContain('my-devices');
  });
});
