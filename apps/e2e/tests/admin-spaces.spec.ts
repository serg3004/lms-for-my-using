import { PrismaClient } from '@prisma/client';
import { expect, test } from '@playwright/test';

import { loginAsDemoAdmin } from '../fixtures/admin-login.js';

test.use({ actionTimeout: 20_000 });

/** Stage 27.21 (S-74): the account owner creates a space, enters it, finds it empty, goes back and archives it; data of the spaces stays apart. */
test('spaces: create, enter, switch back from the header and archive', async ({ page }) => {
  test.setTimeout(180_000);
  // The space chip of the header shows from 1281 px up.
  await page.setViewportSize({ width: 1440, height: 900 });
  const database = new URL(process.env.DATABASE_URL ?? '');
  if (process.env.NODE_ENV !== 'test' || !/(?:^|[_-])test(?:$|[_-])/.test(database.pathname.slice(1))
    || !['localhost', '127.0.0.1', ...(process.env.CI ? ['postgres'] : [])].includes(database.hostname)) {
    throw new Error('Spaces E2E requires a disposable test database');
  }
  const name = `E2E Склад ${Date.now()}`;
  const prefix = 'E2E Склад';
  const cleanup = async () => {
    const db = new PrismaClient();
    try {
      const spaces = await db.organization.findMany({ where: { name: { startsWith: prefix } }, select: { id: true } });
      const ids = spaces.map((item) => item.id);
      await db.auditLog.deleteMany({ where: { organizationId: { in: ids } } });
      await db.session.deleteMany({ where: { organizationId: { in: ids } } });
      await db.user.deleteMany({ where: { organizationId: { in: ids } } });
      await db.organization.deleteMany({ where: { id: { in: ids } } });
    } finally {
      await db.$disconnect();
    }
  };
  try {
    await loginAsDemoAdmin(page);
    const home = await (await page.request.get('/api/v1/auth/me')).json() as { organizationId: string; data?: { organizationId: string } };
    const homeId = home.data?.organizationId ?? home.organizationId;

    await page.goto('/admin/spaces');
    await expect(page.getByRole('heading', { name: 'Пространства', level: 1 })).toBeVisible();
    await expect(page.getByText('Вы видите только своё пространство')).toHaveCount(0);

    // A new space is empty and has its own card.
    await page.getByRole('button', { name: 'Новое пространство' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByPlaceholder('Например, Филиал в Астане').fill(name);
    await dialog.getByRole('button', { name: 'Создать' }).click();
    const card = page.locator('.sp-card', { hasText: name });
    await expect(card).toBeVisible();
    await expect(card.locator('.sp-stats > div', { hasText: 'Курсы' })).toContainText('0');

    // Entering it: a new session, the header shows the new space, and it holds nothing of the old one.
    await card.getByRole('button', { name: 'Открыть' }).click();
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole('button', { name: `Пространство: ${name}` })).toBeVisible();
    const inside = await (await page.request.get('/api/v1/auth/me')).json() as { organizationId: string; roles: string[]; data?: { organizationId: string; roles: string[] } };
    const insideUser = inside.data ?? inside;
    expect(insideUser.organizationId).not.toBe(homeId);
    expect(insideUser.roles).toContain('admin');
    const courses = await (await page.request.get('/api/v1/courses?page=1&pageSize=20')).json() as { items?: unknown[]; data?: { items?: unknown[] } };
    expect((courses.data?.items ?? courses.items ?? []).length).toBe(0);

    // Back by the header chip.
    await page.getByRole('button', { name: `Пространство: ${name}` }).click();
    await page.getByRole('menuitem', { name: 'Demo Company' }).click();
    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole('button', { name: 'Пространство: Demo Company' })).toBeVisible();
    const back = await (await page.request.get('/api/v1/auth/me')).json() as { organizationId: string; data?: { organizationId: string } };
    expect(back.data?.organizationId ?? back.organizationId).toBe(homeId);

    // Archive asks first; the archived space can be restored and nobody can enter it meanwhile.
    await page.goto('/admin/spaces');
    const again = page.locator('.sp-card', { hasText: name });
    await again.getByRole('button', { name: 'В архив' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'В архив' }).click();
    await expect(again).toContainText('В архиве');
    await expect(again.getByRole('button', { name: 'Открыть' })).toHaveCount(0);
    await again.getByRole('button', { name: 'Восстановить' }).click();
    await expect(again.getByRole('button', { name: 'Открыть' })).toBeVisible();
  } finally {
    await cleanup();
  }
});
