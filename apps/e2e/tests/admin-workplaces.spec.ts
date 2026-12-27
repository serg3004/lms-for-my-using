import { AxeBuilder } from '@axe-core/playwright';
import { PrismaClient } from '@prisma/client';
import { expect, test } from '@playwright/test';

import { loginAsDemoAdmin } from '../fixtures/admin-login.js';

test.use({ actionTimeout: 20_000 });

/** Stage 27.18: a workplace code, what the employee finds behind it, the check map, its rules and the audit of reading coordinates. */
test('workplaces: a QR code, its page, the check map and the rules of the distance', async ({ page, browser }) => {
  test.setTimeout(180_000);
  const database = new URL(process.env.DATABASE_URL ?? '');
  if (process.env.NODE_ENV !== 'test' || !/(?:^|[_-])test(?:$|[_-])/.test(database.pathname.slice(1))
    || !['localhost', '127.0.0.1', ...(process.env.CI ? ['postgres'] : [])].includes(database.hostname)) {
    throw new Error('Workplaces E2E requires a disposable test database');
  }
  const stamp = Date.now();
  const checklistTitle = `E2E место ${stamp}`;
  const placeName = `E2E Касса ${stamp}`;
  const prisma = new PrismaClient();
  let organizationId = '';
  let checklistId = '';
  let personId = '';
  const sessionIds: string[] = [];
  try {
    const admin = await prisma.user.findFirstOrThrow({ where: { email: 'admin@demo.com' }, select: { id: true, organizationId: true } });
    organizationId = admin.organizationId;
    // A person and a checklist of its own: nothing here touches what other specs count.
    personId = (await prisma.user.create({ data: { organizationId, email: `wp-${stamp}@example.test`, firstName: 'Место', lastName: `Тест${stamp}`, passwordHash: 'unused' } })).id;
    checklistId = (await prisma.checklist.create({ data: { organizationId, title: checklistTitle, createdBy: admin.id } })).id;
    // One check 55 m from the workplace to be (43.2, 76.9) and one about 1.1 km away.
    for (const latitude of [43.2005, 43.21]) {
      const instance = await prisma.checklistInstance.create({ data: { organizationId, checklistId, userId: personId, status: 'completed', percentage: 90, scored: true, completedAt: new Date() } });
      const session = await prisma.checklistSession.create({ data: { organizationId, instanceId: instance.id, observerId: personId, status: 'completed', timezone: 'UTC', locationCapturePolicy: 'optional' } });
      sessionIds.push(session.id);
      await prisma.checklistLocationCapture.create({ data: { organizationId, sessionId: session.id, capturePoint: 'start', status: 'captured', latitude, longitude: 76.9, accuracyMeters: 10, capturedBy: personId } });
    }
  } finally {
    await prisma.$disconnect();
  }
  const cleanup = async () => {
    const db = new PrismaClient();
    try {
      await db.workplace.deleteMany({ where: { organizationId, name: { startsWith: 'E2E Касса' } } });
      await db.checklistLocationCapture.deleteMany({ where: { sessionId: { in: sessionIds } } });
      await db.checklistSession.deleteMany({ where: { id: { in: sessionIds } } });
      await db.checklistInstance.deleteMany({ where: { organizationId, userId: personId } });
      await db.checklist.deleteMany({ where: { id: checklistId } });
      await db.checklistWorkplaceSettings.updateMany({ where: { organizationId }, data: { geoRadiusMeters: 150, requireSitePhoto: false } });
      await db.user.deleteMany({ where: { id: personId } });
    } finally {
      await db.$disconnect();
    }
  };
  try {
    await loginAsDemoAdmin(page);
    await page.goto('/admin/workplaces');
    await expect(page.getByRole('heading', { name: 'QR рабочих мест', level: 1 })).toBeVisible();

    // A new code that opens the checklist, with the point of the workplace.
    await page.getByRole('button', { name: 'Новый QR' }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Новый QR рабочего места' });
    await expect(dialog).toBeVisible();
    await dialog.getByLabel('Название рабочего места').fill(placeName);
    await dialog.getByLabel('Что открывается').selectOption('checklist');
    await dialog.getByLabel('Объект').selectOption({ label: checklistTitle });
    // The point of the map is folded in the footer of the window.
    await dialog.getByRole('button', { name: 'Место на карте (необязательно)' }).click();
    await dialog.getByLabel('Широта').fill('43.2');
    await dialog.getByLabel('Долгота').fill('76.9');
    await dialog.getByRole('button', { name: 'Сохранить' }).click();
    await expect(dialog).toBeHidden();
    const card = page.locator('li', { hasText: placeName });
    await expect(card).toBeVisible();
    await expect(card.getByText(checklistTitle)).toBeVisible();
    await expect(card.locator('img.wp-qr')).toBeVisible();

    // What the employee sees, and the sheet for printing.
    await card.getByRole('button', { name: 'Проверить скан' }).click();
    const preview = page.getByRole('dialog', { name: 'Так увидит сотрудник' });
    await expect(preview.getByText(placeName)).toBeVisible();
    await expect(preview.getByText('Начать проверку')).toBeVisible();
    await preview.getByRole('button', { name: 'Закрыть' }).last().click();
    await page.getByRole('button', { name: 'Лист для печати' }).click();
    await expect(page.getByRole('dialog', { name: 'Лист для печати' }).getByText(placeName)).toBeVisible();
    await page.getByRole('dialog', { name: 'Лист для печати' }).getByRole('button', { name: 'Закрыть' }).last().click();

    // The address in the code leads a signed-in person to the page of the workplace; a person who is not signed in goes to the login.
    const db = new PrismaClient();
    const token = (await db.workplace.findFirstOrThrow({ where: { organizationId, name: placeName }, select: { token: true } })).token;
    await db.$disconnect();
    await page.goto(`/w/${token}`);
    await expect(page.getByRole('heading', { name: placeName, level: 2 })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Начать проверку' })).toBeVisible();
    const guest = await browser.newContext({ baseURL: new URL(page.url()).origin });
    const guestPage = await guest.newPage();
    await guestPage.goto(`/w/${token}`);
    await expect(guestPage).toHaveURL(/\/login/);
    await guest.close();
    await page.goto('/w/AAAAAAAAAAAAAAAAAAAAAAAA');
    await expect(page.getByText('Этот код не работает')).toBeVisible();

    // The check map: two checks of the checklist, one of them out of the zone.
    await page.goto('/admin/geo-map');
    await expect(page.getByRole('heading', { name: 'Карта проверок', level: 1 })).toBeVisible();
    await page.locator('.gm-filters label.an-field', { hasText: 'Чек-лист' }).locator('select').selectOption({ label: checklistTitle });
    await expect(page.locator('.gm-dot')).toHaveCount(2);
    await expect(page.locator('.gm-kpi > div', { hasText: 'Вне зоны' }).locator('b')).toHaveText('1');
    await page.locator('.gm-dot.gm-far circle').first().click({ force: true });
    await expect(page.locator('.gm-dl')).toContainText('От рабочего места');
    await expect(page.getByText('Вне зоны рабочего места').first()).toBeVisible();

    // The home page says how many checks were made outside the zone, and the reports have the same map in a tab.
    await page.goto('/admin');
    await expect(page.locator('.hd-attn__row', { hasText: 'вне зоны рабочего места' }).locator('b')).toHaveText(/^[1-9]\d* отмет/);
    await page.goto('/admin/reports?tab=map');
    await expect(page.getByRole('tab', { name: 'На карте' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Где проводились проверки' })).toBeVisible();
    await page.goto('/admin/geo-map');
    await page.locator('.gm-filters label.an-field', { hasText: 'Чек-лист' }).locator('select').selectOption({ label: checklistTitle });

    // A wider allowed distance turns the far check into a good one, and it stays after a reload.
    await page.getByRole('button', { name: 'Правила геопозиции' }).click();
    const rules = page.getByRole('dialog', { name: 'Правила геопозиции' });
    await rules.getByLabel(/Допустимое расстояние/).fill('3');
    await rules.getByRole('button', { name: 'Готово' }).click();
    await expect(rules.getByText('от 10 до 5000')).toBeVisible();
    await rules.getByRole('switch', { name: 'Просить фото на месте' }).click({ force: true });
    await rules.getByLabel(/Допустимое расстояние/).fill('2000');
    await rules.getByRole('button', { name: 'Готово' }).click();
    await expect(rules).toBeHidden();
    const saved = new PrismaClient();
    expect((await saved.checklistWorkplaceSettings.findUniqueOrThrow({ where: { organizationId } })).requireSitePhoto).toBe(true);
    await saved.$disconnect();
    await page.locator('.gm-filters label.an-field', { hasText: 'Чек-лист' }).locator('select').selectOption({ label: checklistTitle });
    await expect(page.locator('.gm-dot.gm-far')).toHaveCount(0);
    await page.reload();
    await page.locator('.gm-filters label.an-field', { hasText: 'Чек-лист' }).locator('select').selectOption({ label: checklistTitle });
    await expect(page.locator('.gm-dot.gm-ok')).toHaveCount(2);

    // Reading the coordinates is written to the audit log.
    const audit = new PrismaClient();
    expect(await audit.auditLog.count({ where: { organizationId, action: 'checklist_location.accessed', targetType: 'organization' } })).toBeGreaterThan(0);
    expect(await audit.auditLog.count({ where: { organizationId, action: { in: ['workplace.created', 'workplace.geo_rules_updated'] } } })).toBeGreaterThanOrEqual(2);
    await audit.$disconnect();

    // Accessibility and no sideways scroll, wide and narrow.
    const check = async () => {
      const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
      expect(result.violations.filter(({ impact }) => ['critical', 'serious', 'moderate'].includes(impact ?? '')).map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target.join(' ')) }))).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    };
    for (const width of [1440, 375]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/admin/workplaces');
      await expect(page.locator('li', { hasText: placeName })).toBeVisible();
      await check();
      await page.goto('/admin/geo-map');
      await expect(page.getByRole('heading', { name: 'Где проводились проверки' })).toBeVisible();
      await check();
    }

    // Deleting a code asks first.
    await page.goto('/admin/workplaces');
    await page.locator('li', { hasText: placeName }).getByRole('button', { name: /Удалить/ }).click();
    await page.getByRole('dialog', { name: 'Удалить QR?' }).getByRole('button', { name: 'Удалить' }).click();
    await expect(page.locator('li', { hasText: placeName })).toHaveCount(0);
  } finally {
    await cleanup();
  }
});
