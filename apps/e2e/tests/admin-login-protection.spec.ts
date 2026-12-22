import { expect, test } from '@playwright/test';

import { installLoginProtectionMocks } from '../fixtures/login-protection.js';

test('PR 493: the administrator changes the sign-in limits and lifts a lock', async ({ page }) => {
  const calls = await installLoginProtectionMocks(page);
  await page.goto('/admin/security');
  await expect(page.getByRole('heading', { name: 'Защита входа' })).toBeVisible();
  await expect(page.getByLabel('Неверных паролей до блокировки (3–20)')).toHaveValue('5');

  await page.getByLabel('Неверных паролей до блокировки (3–20)').fill('8');
  await page.getByLabel('Блокировать на (минут, 1–1440)').fill('30');
  await page.getByRole('button', { name: 'Сохранить пределы' }).click();
  await expect(page.getByText('Пределы сохранены.')).toBeVisible();
  expect(calls.saved).toEqual([{ maxFailures: 8, windowMinutes: 15, lockMinutes: 30, logRetentionDays: 90 }]);

  await expect(page.getByText('Сергеева Айгуль')).toBeVisible();
  await page.getByRole('button', { name: 'Разблокировать' }).click();
  await expect(page.getByText('Сейчас никто не заблокирован.')).toBeVisible();
  expect(calls.unlocked).toEqual(['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1']);
});

test('PR 505: an administrator switches sign-in by QR on and chooses the roles and the term', async ({ page }) => {
  const calls = await installLoginProtectionMocks(page);
  await page.goto('/admin/security');
  await expect(page.getByRole('heading', { name: 'Вход по QR-коду' })).toBeVisible();
  await page.getByLabel('Разрешить вход по QR в организации').check();
  await page.getByLabel('Срок сеанса по QR, часов').fill('4');
  await page.getByRole('checkbox', { name: 'Администратор' }).check();
  await expect(page.getByText('лучше не включать')).toBeVisible();
  await page.getByRole('checkbox', { name: 'Администратор' }).uncheck();
  await page.locator('form', { has: page.getByRole('heading', { name: 'Вход по QR-коду' }) }).getByRole('button', { name: 'Сохранить' }).click();
  await expect(page.getByText('Настройки входа по QR сохранены.')).toBeVisible();
  expect(calls.qrSaved).toEqual([{ enabled: true, sessionHours: 4, roles: ['learner', 'mentor', 'instructor'] }]);
});

test('Stage 27.19: the administrator sets the sign-in rules, sees the journal and ends all sessions', async ({ page }) => {
  const calls = await installLoginProtectionMocks(page);
  await page.goto('/admin/security');
  await expect(page.getByRole('heading', { name: 'Журнал входов' })).toBeVisible();
  await expect(page.getByText('Сергеева Айгуль')).toBeVisible();

  await page.locator('#sec-2fa').selectOption('admins');
  await page.getByLabel('Неактивная сессия завершается через (минут, 0 = никогда)').fill('30');
  await page.getByLabel('Разрешённые IP-адреса').fill('203.0.113.0/24');
  await page.locator('form', { has: page.getByRole('heading', { name: 'Вход', exact: true }) }).getByRole('button', { name: 'Сохранить' }).click();
  await expect(page.getByText('Настройки входа сохранены.')).toBeVisible();
  expect(calls.securitySaved).toEqual([{ idleMinutes: 30, twoFactorRoles: ['admin'], allowedIpRanges: ['203.0.113.0/24'], showUserSessions: true }]);

  await page.getByRole('button', { name: 'Завершить все сессии' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Завершить сессии' }).click();
  await expect(page.getByText('Завершено сессий: 3.')).toBeVisible();
  expect(calls.revokedAll).toBe(1);
});

test('Stage 27.19: the password policy page saves the composition, the term and the roles with two-step sign-in', async ({ page }) => {
  const calls = await installLoginProtectionMocks(page);
  await page.goto('/admin/password-policy');
  await expect(page.getByRole('heading', { name: 'Политика паролей', level: 1 })).toBeVisible();
  await page.getByRole('button', { name: 'Применить рекомендуемое' }).click();
  await page.getByRole('switch', { name: 'Администраторы' }).check();
  await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await expect(page.getByText('Политика сохранена.')).toBeVisible();
  expect(calls.policySaved[0]).toMatchObject({ minLength: 12, requireUpper: true, requireSpecial: true, maxAgeDays: 90, historyCount: 8 });
  expect(calls.securitySaved[0]).toMatchObject({ idleMinutes: 30, twoFactorRoles: ['admin'] });
  expect(calls.saved[0]).toMatchObject({ maxFailures: 5, lockMinutes: 15 });
});
