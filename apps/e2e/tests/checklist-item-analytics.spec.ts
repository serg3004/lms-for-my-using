import { expect, test } from '@playwright/test';
import { installSheetAnalyticsMocks, sheetA, sheetB } from '../fixtures/checklist-sheet-analytics.js';

const goneSheet = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

const librarySheet = (id: string, title: string) => ({
  id, organizationId: 'org', title, description: null, status: 'published', scoringMode: 'sum_points', passThreshold: 80, scaleLevels: null, requiresReview: false,
  createdBy: 'admin', creator: null, createdAt: '2026-10-01T16:47:00.000Z', updatedAt: '2026-10-01T16:47:00.000Z',
  items: [{ id: `${id}-item`, checklistId: id, order: 1, text: 'Criterion', points: 10, isRequired: true, photoRequired: false }],
});

test('a checklist ticked in the library opens its analytics from the bulk bar', async ({ page }) => {
  await installSheetAnalyticsMocks(page, 'admin');
  await page.route('**/api/v1/checklists', (route) => route.fulfill({ json: [librarySheet(sheetA, 'Охрана труда'), librarySheet(sheetB, 'Складская приёмка')] }));
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/admin/checklists');
  await page.getByRole('checkbox', { name: 'Выбрать чек-лист: Охрана труда' }).check();
  await page.getByRole('region', { name: 'Выбрано: 1' }).getByRole('button', { name: 'Аналитика' }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/checklists/sheet-analytics/${sheetA}$`));
  await expect(page.getByTestId('item-analytics')).toBeVisible();
  await expect(page.getByRole('table', { name: 'Критерии' }).getByText('Каски надеты')).toBeVisible();
});

for (const width of [390, 1440]) {
  test(`one sheet: cuts, picking criteria with a recount and notes at ${width}px`, async ({ page }) => {
    const requests: URL[] = [];
    await installSheetAnalyticsMocks(page, 'admin', requests);
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/admin/checklists/sheet-analytics/${sheetA}`);
    const detail = page.getByTestId('item-analytics');
    await expect(detail.getByRole('heading', { name: /Охрана труда/ })).toBeVisible();
    // Criteria: the total over all three is 9 of 12 answered, average 7 of 9 points.
    await expect(detail.getByText('Итого по всем')).toBeVisible();
    await expect(detail.getByText('75%', { exact: true }).first()).toBeVisible();
    await expect(detail.getByText('78%', { exact: true }).first()).toBeVisible();
    // Picking only the last criterion recounts the total: 2 of 4 answered, average 1 of 2 points.
    await detail.getByRole('checkbox', { name: 'Учитывать: Каски надеты' }).click();
    await detail.getByRole('checkbox', { name: 'Учитывать: Проход свободен' }).click();
    await expect(page).toHaveURL(/pick=c3/);
    await expect(detail.getByText('Итого по отмеченным (1)')).toBeVisible();
    await expect(detail.getByText('50%', { exact: true }).first()).toBeVisible();
    await detail.getByRole('button', { name: 'Учитывать все' }).click();
    await expect(detail.getByText('Итого по всем')).toBeVisible();
    // Search by text narrows the table.
    await detail.getByLabel('Поиск по тексту').fill('огнетуш');
    await expect(detail.getByRole('table', { name: 'Критерии' }).getByText('Каски надеты')).toHaveCount(0);
    await detail.getByLabel('Поиск по тексту').fill('');
    // Groups, feedback and notes.
    await detail.getByRole('button', { name: 'Группы', exact: true }).click();
    await expect(page).toHaveURL(/cut=groups/);
    await expect(detail.getByRole('table', { name: 'Группы' }).getByText('Каски и проходы')).toBeVisible();
    await expect(detail.getByRole('table', { name: 'Группы' }).getByText('Без группы')).toBeVisible();
    await detail.getByRole('button', { name: 'Обратная связь', exact: true }).click();
    await expect(detail.getByTestId('item-analytics-feedback').filter({ hasText: 'Настроение смены' }).getByText('Хорошее')).toBeVisible();
    await expect(detail.getByTestId('item-analytics-feedback').filter({ hasText: 'Сильные стороны' })).toContainText('Не заполнено: 2');
    await detail.getByRole('button', { name: 'Примечания', exact: true }).click();
    await expect(detail.getByTestId('item-analytics-notes').getByText('Одна каска без ремня')).toBeVisible();
    await detail.getByLabel('Критерий').selectOption('c2');
    await expect(detail.getByTestId('item-analytics-notes').getByText('Коробки у выхода')).toBeVisible();
    await expect(detail.getByTestId('item-analytics-notes').getByText('Одна каска без ремня')).toHaveCount(0);
    await expect(detail.getByRole('link', { name: 'Отчёт сессии' })).toHaveAttribute('href', '/admin/checklists/sessions/s-c2');
    expect(requests.some((url) => url.searchParams.get('by') === 'notes' && url.searchParams.get('itemId') === 'c2')).toBe(true);
    // A reload keeps the cut and the chosen criterion.
    await page.reload();
    await expect(detail.getByTestId('item-analytics-notes').getByText('Коробки у выхода')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await expect(page.locator('main')).not.toContainText(/null|undefined|NaN/);
  });
}

test('a sheet without groups and feedback hides those cuts', async ({ page }) => {
  await installSheetAnalyticsMocks(page, 'admin');
  await page.goto(`/admin/checklists/sheet-analytics/${sheetB}`);
  const detail = page.getByTestId('item-analytics');
  await expect(detail.getByRole('button', { name: 'Критерии', exact: true })).toBeVisible();
  await expect(detail.getByRole('button', { name: 'Примечания', exact: true })).toBeVisible();
  await expect(detail.getByRole('button', { name: 'Группы', exact: true })).toHaveCount(0);
  await expect(detail.getByRole('button', { name: 'Обратная связь', exact: true })).toHaveCount(0);
});

test('a deleted or unavailable sheet says so', async ({ page }) => {
  await installSheetAnalyticsMocks(page, 'admin');
  await page.goto(`/admin/checklists/sheet-analytics/${goneSheet}`);
  await expect(page.getByText('Этот чек-лист удалён или недоступен вам.')).toBeVisible();
});

test('a sheet without sessions in the period says so', async ({ page }) => {
  await installSheetAnalyticsMocks(page, 'admin');
  await page.route(/\/api\/v1\/checklists\/[^/]+\/analytics\/items/, (route) => route.fulfill({ json: { by: 'criteria', instances: 0, criteria: [], groups: [], feedback: [], period: { from: '2026-10-01T00:00:00.000Z', to: '2026-11-01T00:00:00.000Z' }, truncated: false } }));
  await page.goto(`/admin/checklists/sheet-analytics/${sheetA}`);
  await expect(page.getByText('По этому чек-листу за период ещё нет сессий.')).toBeVisible();
});

test.describe('export of the current view (PR 463)', () => {
  test('the overview and the picked criteria download with the filters of the screen', async ({ page }) => {
    const exportRequests: URL[] = [];
    await installSheetAnalyticsMocks(page, 'admin', [], exportRequests);
    await page.goto('/admin/checklists/sheet-analytics');
    const [csv] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Скачать CSV' }).click()]);
    expect(csv.suggestedFilename()).toBe('checklist-analytics-sheets-2026-11-11.csv');
    expect(exportRequests.at(-1)?.searchParams.get('view')).toBe('sheets');
    expect(exportRequests.at(-1)?.searchParams.get('checklistIds')).toBeNull();
    expect(exportRequests.at(-1)?.searchParams.get('format')).toBe('csv');

    await page.goto(`/admin/checklists/sheet-analytics/${sheetA}`);
    const detail = page.getByTestId('item-analytics');
    // Wait for the loaded screen and for each pick to land before the next click: a click during a re-render was lost (flake on main, 2026-11-18).
    await expect(detail.getByText('Итого по всем')).toBeVisible();
    await detail.getByRole('checkbox', { name: 'Учитывать: Каски надеты' }).click();
    await expect(page).toHaveURL(/pick=c2(,|%2C)c3/);
    await detail.getByRole('checkbox', { name: 'Учитывать: Проход свободен' }).click();
    await expect(page).toHaveURL(/pick=c3/);
    // The address changes before the screen is redrawn, and the download takes what the screen shows: wait for the screen too.
    await expect(detail.getByRole('checkbox', { name: 'Учитывать: Проход свободен' })).not.toBeChecked();
    await detail.getByLabel('Сортировка').selectOption('completion');
    const [xlsx] = await Promise.all([page.waitForEvent('download'), detail.getByRole('button', { name: 'Скачать Excel' }).click()]);
    expect(xlsx.suggestedFilename()).toBe('checklist-analytics-criteria-2026-11-11.xlsx');
    const request = exportRequests.at(-1)!;
    expect(request.searchParams.get('view')).toBe('criteria');
    expect(request.searchParams.get('checklistId')).toBe(sheetA);
    expect(request.searchParams.get('pick')).toBe('c3');
    expect(request.searchParams.get('sort')).toBe('completion');
    expect(request.searchParams.get('format')).toBe('xlsx');
  });

  test('an empty view says there is nothing to export and a failed export shows an error', async ({ page }) => {
    await installSheetAnalyticsMocks(page, 'admin');
    await page.route('**/api/v1/checklists/analytics/export**', (route) => route.fulfill({ json: { filename: 'x.csv', csv: '', rows: [['Чек-лист']], rowCount: 0 } }));
    await page.goto('/admin/checklists/sheet-analytics');
    await page.getByRole('button', { name: 'Скачать CSV' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'нечего выгружать' })).toBeVisible();
    await page.route('**/api/v1/checklists/analytics/export**', (route) => route.fulfill({ status: 500, json: { message: 'boom' } }));
    await page.getByRole('button', { name: 'Скачать Excel' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Не удалось выгрузить этот вид' })).toBeVisible();
  });
});
