import { expect, test } from '../fixtures/isolated-test.js';
import { loginAsDemoAdmin } from '../fixtures/admin-login.js';

// Stage 27.12, scenarios S-50..S-52 of admin-app/SCENARIOS.md on the real API:
// slices of progress with a filter and the period, an own period, a file, a saved view,
// a ready report and its schedule (on/off, run now) and the history of made files; the dashboard of the analytics page and the report builder (stage 28.6).
test('S-50..S-52: progress slices, own period, saved view, ready report, schedule and history', async ({ page }) => {
  test.setTimeout(240_000);
  await loginAsDemoAdmin(page);

  // S-50: «Отчёты» → slice «Подразделения» → filter → period → file.
  await page.goto('/admin/reports');
  await expect(page.getByRole('heading', { level: 1, name: 'Отчёты' })).toBeVisible();
  await page.getByRole('tab', { name: 'Подразделения' }).click();
  await expect(page.getByRole('table')).toBeVisible();
  const start = page.getByRole('combobox', { name: 'Дата начала' });
  await start.selectOption('30');
  await page.getByRole('button', { name: 'Добавить фильтр' }).click();
  await page.getByRole('menuitem', { name: 'Статус выполнения' }).click();
  await page.getByRole('combobox', { name: 'Статус выполнения' }).selectOption('overdue');
  await expect(page.getByRole('table').or(page.getByText('Ничего не найдено'))).toBeVisible();
  await page.getByRole('button', { name: 'Сбросить', exact: true }).click();
  await page.getByRole('button', { name: 'Экспорт', exact: true }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: 'Экспорт в CSV' }).click()]);
  expect(download.suggestedFilename()).toMatch(/\.csv$/);
  await expect(page.getByRole('status').filter({ hasText: 'Файл готов' })).toBeVisible();

  // S-51: an own period: the start after the end is refused, a right one is applied.
  await start.selectOption('custom');
  await page.getByLabel('С', { exact: true }).fill('2026-02-10');
  await page.getByLabel('По', { exact: true }).fill('2026-02-01');
  await expect(page.getByRole('alert').filter({ hasText: 'Начало позже конца' }).first()).toBeVisible();
  await page.getByLabel('По', { exact: true }).fill('2026-12-31');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('table').or(page.getByText('Ничего не найдено'))).toBeVisible();

  // The view is saved under its own name and stands under the filters.
  const viewName = `Вид ${Date.now()}`;
  await page.getByRole('button', { name: 'Сохранить вид' }).click();
  await page.getByRole('dialog').getByLabel('Название').fill(viewName);
  await page.getByRole('dialog').getByRole('button', { name: 'Сохранить' }).click();
  await expect(page.getByRole('button', { name: viewName, exact: true })).toBeVisible();

  // S-52: a ready report is set up, saved and made; it goes on a schedule.
  await page.getByRole('tab', { name: 'Готовые отчёты' }).click();
  await page.getByRole('button', { name: 'Сформировать' }).first().click();
  const build = page.getByRole('dialog').first();
  await expect(build.getByRole('status')).toContainText('В отчёте будет');
  const reportName = `Отчёт ${Date.now()}`;
  await build.getByRole('button', { name: 'Сохранить отчёт' }).click();
  await page.getByRole('dialog').last().getByLabel('Название отчёта').fill(reportName);
  await page.getByRole('dialog').last().getByRole('button', { name: 'Сохранить' }).click();
  await build.getByRole('button', { name: 'Сформировать' }).click();
  const made = page.getByRole('dialog').first();
  await expect(made.getByRole('button', { name: /Выгрузить/ })).toBeVisible();
  await made.getByRole('button', { name: 'Закрыть' }).last().click();

  await page.getByRole('tab', { name: 'Сохранённые' }).click();
  const savedRow = page.getByRole('row').filter({ hasText: reportName });
  await savedRow.getByRole('button', { name: 'Отправлять по расписанию' }).click();
  const schedule = page.getByRole('dialog');
  await schedule.getByLabel('Кому (почта)').fill('admin@demo.com');
  await schedule.getByRole('button', { name: 'Создать' }).click();
  await expect(schedule).toBeHidden();

  const row = page.getByRole('row').filter({ hasText: reportName });
  await expect(row).toBeVisible();
  const toggle = row.getByRole('switch');
  await expect(toggle).toBeChecked();
  await toggle.click({ force: true });
  await expect(toggle).not.toBeChecked();
  await toggle.click({ force: true });
  await expect(toggle).toBeChecked();
  await row.getByRole('button', { name: 'Отправить сейчас' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Отправлено' })).toBeVisible();

  await page.getByRole('tab', { name: 'История выгрузок' }).click();
  await expect(page.getByRole('row').filter({ hasText: reportName }).filter({ hasText: 'Расписание' })).toBeVisible();

  // The dashboard of the analytics page and the report builder.
  await page.goto('/admin/analytics');
  await expect(page.getByRole('heading', { level: 1, name: 'Аналитика обучения' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Показатели по курсам' })).toBeVisible();
  await page.getByRole('tab', { name: 'Конструктор отчётов' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Аналитика', exact: true })).toBeVisible();
  await expect(page).toHaveURL(/tab=builder/);
});
