import { expect, test } from '../fixtures/isolated-test.js';

// Stage 27.7: an administrator looks at a colleague's screens in view-only mode and comes back.
test('administrator views the learner area as a colleague, read only, and exits', async ({ page }) => {
  test.setTimeout(150_000);
  // The demo admin login is limited to 5 a minute and neighbouring specs use it too: retry after a pause.
  for (let attempt = 0; attempt < 5; attempt += 1) {
    await page.goto('/login');
    await page.locator('input[name="organizationId"]').fill('demo-company');
    await page.locator('input[name="email"]').fill('admin@demo.com');
    await page.locator('input[name="password"]').fill('Demo1234!');
    await page.locator('button[type="submit"]').click();
    try {
      await expect(page).toHaveURL(/\/admin$/, { timeout: 10_000 });
      break;
    } catch (error) {
      if (attempt === 4) throw error;
      await page.waitForTimeout(15_000);
    }
  }

  await page.goto('/admin/users');
  await page.getByLabel('Поиск пользователей').fill('learner@demo.com');
  const row = page.getByRole('row').filter({ hasText: 'learner@demo.com' });
  await expect(row).toBeVisible();
  await expect(page.getByRole('row')).toHaveCount(2);
  await row.getByRole('button', { name: /Ещё действия/ }).click();
  await page.getByRole('menuitem', { name: 'Посмотреть как этот сотрудник' }).click();

  await expect(page).toHaveURL(/\/learn/);
  const banner = page.getByRole('status').filter({ hasText: 'Только чтение' });
  await expect(banner).toBeVisible();

  // The administrator's own screens are closed while looking through the learner's eyes.
  await page.goto('/admin/users');
  await expect(page.getByText('Доступ запрещён')).toBeVisible();
  await expect(banner).toBeVisible();

  await page.goto('/learn');
  await page.getByRole('button', { name: 'Выйти из просмотра' }).click();
  await expect(page).toHaveURL(/\/admin\/users$/);
  await expect(page.getByRole('status').filter({ hasText: 'Только чтение' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Пользователи' })).toBeVisible();
});
