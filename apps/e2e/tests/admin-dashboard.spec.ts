import { request as playwrightRequest } from '@playwright/test';

import { expect, test } from '../fixtures/isolated-test.js';
import { loginAsDemoAdmin } from '../fixtures/admin-login.js';

// Stage 27.13 on the real API: the home page of an administrator (cards, chart with a period, funnel,
// system state, deadlines, activity, learning map) and «Единый дашборд» (tiles, files, key for BI tools).
test('27.13: home page, own period, system check, unified dashboard, files and the key', async ({ page }) => {
  test.setTimeout(180_000);
  await loginAsDemoAdmin(page);

  await page.goto('/admin');
  await expect(page.getByRole('heading', { level: 1 })).toContainText(/Доброе утро|Добрый день|Добрый вечер|Здравствуйте/);
  await expect(page.getByRole('heading', { level: 2, name: 'Прохождение обучения' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Воронка обучения' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Ближайшие сроки' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Карта обучения' })).toBeVisible();

  // The chart: a tab and an own period (a wrong one is refused, the numbers stay).
  await page.getByRole('tab', { name: 'Завершения' }).click();
  await page.getByRole('group', { name: 'Период' }).getByRole('button', { name: 'Свой период' }).click();
  await page.getByLabel('С', { exact: true }).fill('2026-02-10');
  await page.getByLabel('По', { exact: true }).fill('2026-02-01');
  await expect(page.getByRole('alert').filter({ hasText: 'Начало позже конца' }).first()).toBeVisible();
  await page.getByLabel('По', { exact: true }).fill('2026-12-31');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 2, name: 'Прохождение обучения' })).toBeVisible();

  // The system card asks again.
  const system = page.getByRole('region', { name: 'Состояние системы' });
  await expect(system.getByText('PostgreSQL')).toBeVisible();
  await system.getByRole('button', { name: 'Проверить' }).click();
  await expect(system.getByText(/Проверено в/)).toBeVisible();

  // Activity tabs.
  await page.getByRole('tab', { name: 'Люди' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Последняя активность' })).toBeVisible();

  // «Единый дашборд» from the menu.
  await page.getByRole('link', { name: 'Единый дашборд' }).first().click();
  await expect(page).toHaveURL(/\/admin\/bi$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Единый дашборд' })).toBeVisible();
  await expect(page.getByText('Выполнение обучения')).toBeVisible();
  await expect(page.getByText('Просрочено назначений')).toBeVisible();

  // A file for BI.
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#main-content').getByRole('button', { name: 'Обучение', exact: true }).click()]);
  expect(download.suggestedFilename()).toMatch(/^bi-learning-.*\.csv$/);

  // The key: shown once, works for the read-only door, stops when switched off.
  const toggle = page.getByRole('switch', { name: 'Доступ по API' });
  // A key left on by an earlier run is turned off first, so that a new one is made and shown.
  await expect(toggle).toBeEnabled();
  if (await toggle.isChecked()) await toggle.uncheck();
  await expect(toggle).toBeEnabled();
  await toggle.check();
  const key = await page.getByLabel('Ключ', { exact: true }).inputValue();
  expect(key).toMatch(/^lmsbi_/);
  // A fresh client without the cookies of the signed-in administrator: only the key speaks.
  const origin = new URL(page.url()).origin;
  const client = await playwrightRequest.newContext();
  const ok = await client.get(`${origin}/api/v1/bi/export/summary?format=json`, { headers: { Authorization: `Bearer ${key}` } });
  expect(ok.status()).toBe(200);
  expect((await ok.json()).rows.length).toBe(7);
  const other = await client.get(`${origin}/api/v1/reports/summary`, { headers: { Authorization: `Bearer ${key}` } });
  expect([401, 403]).toContain(other.status());
  await toggle.uncheck();
  await expect(toggle).not.toBeChecked();
  await expect(toggle).toBeEnabled(); // the server has switched the key off
  const closed = await client.get(`${origin}/api/v1/bi/export/summary?format=json`, { headers: { Authorization: `Bearer ${key}` } });
  expect(closed.status()).toBe(401);
  await client.dispose();
});
