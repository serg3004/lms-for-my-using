import { expect, test } from '@playwright/test';

import { qrCode, installQrMocks, newQrState } from '../fixtures/qr-login.js';

test('PR 617: the sign-in page shows the QR of the organization, and its link opens the number sign-in with the organization filled in', async ({ page }) => {
  await installQrMocks(page, newQrState());
  await page.goto('/login');
  await page.getByRole('button', { name: 'QR', exact: true }).click();
  await expect(page.getByText('Введите ID организации, чтобы получить QR.')).toBeVisible();
  await page.locator('#qrOrganizationId').fill('demo');
  await expect(page.getByRole('img', { name: 'QR для входа с телефона' })).toBeVisible();
  const link = await page.getByRole('link', { name: 'Открыть вход на этом устройстве' }).getAttribute('href');
  expect(link).toMatch(/\/login\?org=demo&method=number$/);

  await page.goto(link!);
  await expect(page.getByLabel('ID организации')).toHaveValue('demo');
  await expect(page.getByLabel('Табельный номер')).toBeVisible();
  await expect(page.getByLabel('Ф.И.О.')).toBeVisible();
});

test('PR 505: the phone confirms a sign-in request once', async ({ browser }) => {
  const state = newQrState();
  const phone = await (await browser.newContext()).newPage();
  await installQrMocks(phone, state);

  await phone.goto(`/qr-login#${qrCode}`);
  await expect(phone.getByText('Chrome · Windows')).toBeVisible();
  await expect(phone.getByText('203.0.x.x')).toBeVisible();
  expect(state.approved).toHaveLength(0);
  await phone.getByRole('button', { name: 'Подтвердить вход' }).click();
  await expect(phone.getByText('Вход подтверждён.')).toBeVisible();
  expect(state.approved).toEqual([qrCode]);
  await phone.context().close();
});

test('PR 505: declining on the phone is recorded and nothing is delivered', async ({ browser }) => {
  const state = newQrState();
  const phone = await (await browser.newContext()).newPage();
  await installQrMocks(phone, state);

  await phone.goto(`/qr-login#${qrCode}`);
  await phone.getByRole('button', { name: 'Это не я' }).click();
  await expect(phone.getByText('Вход отклонён.')).toBeVisible();
  expect(state.delivered).toBe(false);
  expect(state.approved).toHaveLength(0);
  await phone.context().close();
});

test('PR 505: a phone that is not signed in, or whose role is not allowed, is told what to do', async ({ browser }) => {
  const state = newQrState();
  const phone = await (await browser.newContext()).newPage();
  await installQrMocks(phone, state);

  state.phoneSignedIn = false;
  await phone.goto(`/qr-login#${qrCode}`);
  await expect(phone.getByText('Сначала войдите в систему на этом телефоне')).toBeVisible();
  await expect(phone.getByRole('link', { name: 'Перейти ко входу' })).toHaveAttribute('href', '/login');

  state.phoneSignedIn = true;
  state.phoneAllowed = false;
  await phone.reload();
  await phone.getByRole('button', { name: 'Подтвердить вход' }).click();
  await expect(phone.getByText('Вход по QR для вашей роли не разрешён.')).toBeVisible();
  expect(state.approved).toHaveLength(0);

  await phone.goto('/qr-login#' + 'X'.repeat(43));
  await phone.reload();
  await expect(phone.getByText('Код недействителен или устарел.')).toBeVisible();
  await phone.context().close();
});
