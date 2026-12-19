import { expect, test } from '../fixtures/isolated-test.js';
import { loginAsDemoAdmin } from '../fixtures/admin-login.js';

// Stage 27.12, scenarios S-50..S-52 of admin-app/SCENARIOS.md on the real API:
// slices of progress with a filter and the period, an own period, a file, a saved view,
// a ready report and its schedule (on/off, run now) and the history of made files; the analytics page with its own period.
test('S-50..S-52: progress slices, own period, saved view, ready report, schedule and history', async ({ page }) => {
  test.setTimeout(240_000);
  await loginAsDemoAdmin(page);

  // S-50: «Отчёты» → slice «Подразделения» → filter → period → file.
  await page.goto('/admin/reports');
  await expect(page.getByRole('heading', { level: 1, name: 'Отчёты' })).toBeVisible();
  await page.getByRole('tab', { name: 'Подразделения' }).click();
  await expect(page.getByRole('table')).toBeVisible();
  await page.getByLabel('Период').selectOption('30');
  await page.getByRole('button', { name: '+ Добавить фильтр' }).click();
  await page.getByRole('menuitem', { name: 'Результат' }).click();
  await page.getByRole('combobox', { name: 'Результат' }).selectOption('overdue');
  await expect(page.getByRole('table').or(page.getByText('Нет данных для этого вида'))).toBeVisible();
  await page.getByRole('button', { name: 'Сбросить фильтры' }).click();
  await page.getByRole('button', { name: 'Выгрузить' }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: 'CSV' }).click()]);
  expect(download.suggestedFilename()).toMatch(/\.csv$/);
  await expect(page.getByRole('status').filter({ hasText: 'Файл готов' })).toBeVisible();

  // S-51: an own period: the start after the end is refused, a right one is applied.
  await page.getByLabel('Период').selectOption('custom');
  await page.getByLabel('С', { exact: true }).fill('2026-02-10');
  await page.getByLabel('По', { exact: true }).fill('2026-02-01');
  await expect(page.getByRole('alert').filter({ hasText: 'Начало позже конца' }).first()).toBeVisible();
  await page.getByLabel('По', { exact: true }).fill('2026-12-31');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('table').or(page.getByText('Нет данных для этого вида'))).toBeVisible();

  // The view is saved under its own name and found on the «Сохранённые» tab.
  const viewName = `Вид ${Date.now()}`;
  await page.getByRole('button', { name: 'Сохранить вид' }).click();
  await page.getByRole('dialog').getByLabel('Название').fill(viewName);
  await page.getByRole('dialog').getByRole('button', { name: 'Сохранить' }).click();
  await expect(page.getByText('Вид сохранён')).toBeVisible();
  await page.getByRole('tab', { name: 'Сохранённые' }).click();
  await expect(page.getByRole('button', { name: viewName, exact: true })).toBeVisible();

  // S-52: a ready report is opened, its settings are saved, it goes on a schedule.
  await page.getByRole('tab', { name: 'Готовые отчёты' }).click();
  await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Открыть' }).first().click();
  const dialog = page.getByRole('dialog').first();
  await expect(dialog.getByRole('table').or(dialog.getByText('Нет данных для этого вида'))).toBeVisible();
  await dialog.getByRole('button', { name: 'Отправлять по расписанию' }).click();
  const scheduleName = `Расписание ${Date.now()}`;
  await page.getByRole('dialog').last().getByLabel('Название').fill(scheduleName);
  await page.getByRole('dialog').last().getByRole('button', { name: 'Сохранить' }).click();
  await expect(dialog.getByText('Расписание создано')).toBeVisible();
  await dialog.getByRole('button', { name: 'Закрыть' }).click();

  await page.getByRole('tab', { name: 'Расписание' }).click();
  const row = page.getByRole('row').filter({ hasText: scheduleName });
  await expect(row).toBeVisible();
  const toggle = row.getByRole('checkbox');
  await expect(toggle).toBeChecked();
  await toggle.uncheck();
  await expect(toggle).not.toBeChecked();
  await toggle.check();
  await expect(toggle).toBeChecked();
  await row.getByRole('button', { name: /Действия/ }).click();
  await page.getByRole('menuitem', { name: 'Запустить сейчас' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Уведомление отправлено' })).toBeVisible();

  await page.getByRole('tab', { name: 'История' }).click();
  await expect(page.getByRole('row').filter({ hasText: scheduleName }).filter({ hasText: 'По расписанию' })).toBeVisible();

  // The analytics page with an own period.
  await page.goto('/admin/analytics');
  await expect(page.getByRole('heading', { level: 1, name: 'Аналитика' })).toBeVisible();
  await page.getByLabel('Период').selectOption('custom');
  await page.getByLabel('С', { exact: true }).fill('2026-01-01');
  await page.getByLabel('По', { exact: true }).fill('2026-12-31');
  await expect(page.getByText('Обученность').first()).toBeVisible();
  await page.getByRole('link', { name: 'Отчёты и файлы' }).click();
  await expect(page).toHaveURL(/\/admin\/reports$/);
});
