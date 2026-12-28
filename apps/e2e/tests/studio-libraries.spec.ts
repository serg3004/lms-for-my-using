import { AxeBuilder } from '@axe-core/playwright';
import { PrismaClient } from '@prisma/client';
import { expect, request as playwrightRequest, test, type Locator } from '@playwright/test';

import { loginAsDemoAdmin } from '../fixtures/admin-login.js';

const API = 'http://127.0.0.1:3000/api/v1';

/** Stage 27.16: cards and covers in the libraries of the studio, and the analytics tab of longreads with its dashboards. */
test('studio libraries: cards, cover, analytics tab and a dashboard of one\'s own', async ({ page }) => {
  test.setTimeout(180_000);
  const stamp = Date.now();
  const api = await playwrightRequest.newContext();
  // The demo administrator may sign in 5 times a minute and the shard shares the account: wait and try again.
  let login = await api.post(`${API}/auth/login`, { data: { organizationId: 'demo-company', email: 'admin@demo.com', password: 'Demo1234!' } });
  for (let attempt = 0; attempt < 5 && login.status() === 429; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 15_000));
    login = await api.post(`${API}/auth/login`, { data: { organizationId: 'demo-company', email: 'admin@demo.com', password: 'Demo1234!' } });
  }
  expect(login.ok(), await login.text()).toBeTruthy();
  const session = ((await login.json()).data ?? await login.json()) as { accessToken: string; user: { organizationId: string } };
  const headers = { Authorization: `Bearer ${session.accessToken}` };
  // The longread feature is switched on for the organization (a disposable test database only).
  const database = new URL(process.env.DATABASE_URL ?? '');
  if (process.env.NODE_ENV !== 'test' || !/(?:^|[_-])test(?:$|[_-])/.test(database.pathname.slice(1))
    || !['localhost', '127.0.0.1', ...(process.env.CI ? ['postgres'] : [])].includes(database.hostname)) {
    throw new Error('Studio libraries E2E requires a disposable test database');
  }
  const prisma = new PrismaClient();
  try { await prisma.organization.update({ where: { id: session.user.organizationId }, data: { longreadEnabled: true } }); } finally { await prisma.$disconnect(); }
  const title = `E2E студия ${stamp}`;
  const longread = await api.post(`${API}/longreads`, { headers, data: { title } });
  expect(longread.ok(), await longread.text()).toBeTruthy();
  const longreadId = ((await longread.json()).data ?? await longread.json()).id as string;
  const test1 = await api.post(`${API}/assessments`, { headers, data: { organizationId: session.user.organizationId, title: `${title} тест`, slug: `e2e-studio-${stamp}` } });
  expect(test1.ok(), await test1.text()).toBeTruthy();

  await loginAsDemoAdmin(page);

  // The longread library: the switch gives cards; «Обложка…» saves a colour and an icon.
  await page.goto('/admin/longreads');
  await page.getByRole('button', { name: 'Карточки' }).click();
  await expect(page.getByRole('link', { name: title }).first()).toBeVisible();
  await page.getByRole('button', { name: `Действия с лонгридом «${title}»` }).click();
  await page.getByRole('menuitem', { name: 'Обложка…' }).click();
  const cover = page.getByRole('dialog', { name: 'Обложка' });
  await expect(cover).toBeVisible();
  await cover.getByRole('button', { name: 'Сохранить' }).click();
  await expect(cover).toBeHidden();
  const saved = await api.get(`${API}/object-covers?type=longread`, { headers });
  const covers = ((await saved.json()).data ?? await saved.json()) as { items?: { id: string }[] } | { id: string }[];
  const rows = Array.isArray(covers) ? covers : (covers.items ?? []);
  expect(rows.some((row) => row.id === longreadId)).toBeTruthy();

  // The tests library shows cards as well.
  await page.goto('/admin/assessments');
  await page.getByRole('button', { name: 'Карточки' }).click();
  await expect(page.getByRole('link', { name: `${title} тест` }).first()).toBeVisible();

  // «Переименовать» in the menu of a test, a checklist and a longread saves the new name.
  const rename = async (menu: Locator, next: string) => {
    await menu.first().click();
    await page.getByRole('menuitem', { name: 'Переименовать' }).click();
    const window = page.getByRole('dialog', { name: 'Переименовать' });
    await window.getByLabel('Название').fill(next);
    await window.getByRole('button', { name: 'Сохранить' }).click();
    await expect(window).toBeHidden();
  };
  await rename(page.getByRole('button', { name: `Действия: ${title} тест` }), `${title} тест 2`);
  await expect(page.getByRole('link', { name: `${title} тест 2` }).first()).toBeVisible();
  const sheet = await api.post(`${API}/checklists`, { headers, data: { organizationId: session.user.organizationId, title: `${title} лист` } });
  expect(sheet.ok(), await sheet.text()).toBeTruthy();
  await page.goto(`/admin/checklists?q=${stamp}`);
  await rename(page.getByRole('row', { name: `${title} лист` }).getByRole('button', { name: 'Действия', exact: true }), `${title} лист 2`);
  await expect(page.getByText(`${title} лист 2`).first()).toBeVisible();
  await page.goto(`/admin/longreads?q=${stamp}`);
  await rename(page.getByRole('button', { name: `Действия с лонгридом «${title}»` }), `${title} новое`);
  await expect(page.getByText(`${title} новое`).first()).toBeVisible();

  // The analytics tab: key numbers, filters and a new dashboard with a hidden card that stays after a reload.
  await page.goto('/admin/longreads');
  await page.getByRole('link', { name: 'Аналитика' }).first().click();
  await expect(page).toHaveURL(/\/admin\/longreads\/analytics$/);
  await expect(page.getByText('Ключевые числа')).toBeVisible();
  await expect(page.getByLabel('Период')).toBeVisible();
  await page.getByRole('button', { name: /Новый дашборд/ }).click();
  const naming = page.getByRole('dialog', { name: 'Новый дашборд' });
  await naming.getByLabel('Название дашборда').fill(`Неделя ${stamp}`);
  await naming.getByRole('button', { name: 'Создать' }).click();
  await expect(page.getByRole('tab', { name: `Неделя ${stamp}` })).toBeVisible();
  await page.getByRole('button', { name: 'Настроить дашборд' }).click();
  await page.getByRole('checkbox', { name: 'Скрыть' }).nth(1).check();
  await page.getByRole('button', { name: 'Сохранить' }).click();
  await expect(page.getByText('Где читатели останавливаются')).toHaveCount(0);
  await page.reload();
  await page.getByRole('tab', { name: `Неделя ${stamp}` }).click();
  await expect(page.getByText('Ключевые числа')).toBeVisible();
  await expect(page.getByText('Где читатели останавливаются')).toHaveCount(0);

  // «Отмена» returns the saved layout: the card hidden in the editor comes back.
  await page.getByRole('button', { name: 'Настроить дашборд' }).click();
  await page.getByRole('checkbox', { name: 'Скрыть' }).nth(0).check();
  await page.getByRole('button', { name: 'Отмена' }).click();
  await expect(page.getByText('Ключевые числа')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Настроить дашборд' })).toBeVisible();

  // Accessibility and no sideways scroll: the analytics page and the cards of the library, wide and narrow.
  const audit = async () => {
    const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(result.violations.filter(({ impact }) => ['critical', 'serious', 'moderate'].includes(impact ?? '')).map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target.join(' ')) }))).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  };
  for (const width of [1440, 375]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/admin/longreads/analytics');
    await expect(page.getByText('Ключевые числа')).toBeVisible();
    await audit();
    await page.goto('/admin/longreads');
    await expect(page.getByRole('link', { name: title }).first()).toBeVisible();
    await audit();
    await page.getByRole('button', { name: 'Карточки' }).click();
    await expect(page.getByRole('link', { name: title }).first()).toBeVisible();
    await audit();
    for (const path of ['/admin/assessments', '/admin/checklists']) {
      await page.goto(path);
      await page.getByRole('button', { name: 'Карточки' }).click();
      await expect(page.locator('.lib-cards')).toBeVisible();
      await audit();
    }
  }
});
