import { expect, test, type Page } from '@playwright/test';
import { progressReaderServer, continueEditorServer, openContinuePreview } from '../fixtures/longread-progress.js';
async function answer(page: Page, index: number, good: boolean) {
  const block = page.getByRole('region', { name: `Exercise ${index + 1}`, exact: true });
  if (index === 1) for (const option of await block.getByRole('checkbox').all()) await option.uncheck();
  await block.getByLabel(good ? 'Good' : 'Bad', { exact: true }).check(); await block.getByRole('button', { name: 'Проверить ответ', exact: true }).click();
  await expect(block.getByRole('status')).toContainText(good ? '8 / 8' : '0 / 8');
}
test('A and B unlock only their prefixes; refresh retains completion and one chapter finishes once', async ({ page }) => {
  const server = progressReaderServer(); await server.attach(page);
  const chapters = page.getByRole('navigation', { name: 'Главы', exact: true });
  await expect(chapters.getByRole('button', { name: 'Вторая глава Закрыта' })).toBeDisabled();
  await expect(page.getByText('Чтобы продолжить, завершите главу «Первая глава».')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Exercise 2', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Продолжить', exact: true })).toBeDisabled();
  await answer(page, 0, true); await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Exercise 2', exact: true })).toBeVisible(); await answer(page, 1, false);
  await expect(page.getByText('Есть неверные ответы. Исправьте их и проверьте снова.').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Продолжено', exact: true })).toBeDisabled();
  await page.getByRole('region', { name: 'Exercise 2', exact: true }).getByRole('button', { name: 'Новая попытка', exact: true }).click(); await answer(page, 1, true);
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click(); await page.getByRole('button', { name: 'Завершить главу', exact: true }).click();
  await page.reload();
  const progress = page.getByRole('progressbar', { name: /обязательных глав/ });
  await expect(progress).toHaveAttribute('value', '1');
  await expect(progress).toHaveAttribute('max', '2');
  await page.getByRole('button', { name: 'Следующая глава', exact: true }).click(); await page.getByRole('button', { name: 'Завершить главу', exact: true }).click();
  await expect(progress).toHaveAttribute('value', '2');
  await expect(chapters.getByRole('button', { name: 'Первая глава Пройдена' })).toBeEnabled();
  expect(server.summary().completed).toBe(true);
});
test('shows exhausted attempts distinctly from an unavailable file', async ({ page }) => {
  const server = progressReaderServer({ fileUnavailable: true }); await server.attach(page);
  await answer(page, 0, false); await page.getByRole('region', { name: 'Exercise 1', exact: true }).getByRole('button', { name: 'Новая попытка', exact: true }).click(); await answer(page, 0, false);
  await expect(page.getByRole('region', { name: 'Состояние прохождения' })).toContainText('попытки исчерпаны');
  await expect(page.getByRole('region', { name: 'Состояние прохождения' })).toContainText('Файл недоступен');
});
test('client clock cannot release a timed button; server refresh releases it', async ({ page }) => {
  await page.clock.install();
  const server = progressReaderServer({ mode: 'free', seconds: 60 }); await server.attach(page);
  await expect(page.getByRole('button', { name: 'Продолжить', exact: true })).toBeDisabled();
  await page.clock.fastForward(120_000);
  await expect(page.getByRole('button', { name: 'Продолжить', exact: true })).toBeDisabled();
  server.setElapsed(60); await page.clock.fastForward(3000);
  await expect(page.getByRole('button', { name: 'Продолжить', exact: true })).toBeEnabled();
});
for (const [locale, name] of [['ru', 'Продолжить'], ['en', 'Continue'], ['kk', 'Жалғастыру'], ['zh', '继续']] as const) test(`${locale}: Continue is localized and keyboard-accessible at 375px`, async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 }); const server = progressReaderServer({ mode: 'free' }); await server.attach(page, locale);
  const button = page.getByRole('button', { name, exact: true }); await button.focus(); await button.press('Enter');
  await expect(page.getByRole('region', { name: 'Exercise 2', exact: true })).toBeVisible(); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
for (const role of ['admin', 'instructor'] as const) test(`${role} authors a Continue rule and minimum server time`, async ({ page }) => {
  const server = continueEditorServer(); await server.attach(page, { role });
  await page.locator('.lr-block-label').first().click();
    await page.getByLabel('Условие продолжения', { exact: true }).selectOption('answered'); await page.getByLabel('Минимум секунд с открытия главы (0 — без ожидания)', { exact: true }).fill('45');
  await expect.poll(() => server.writes.at(-1)?.chapters[0]?.blocks[0]?.content).toEqual({ mode: 'answered', minViewSeconds: 45 });
});
test('author preview never writes a Continue action or learning progress', async ({ page }) => {
  const writes = await openContinuePreview(page); await page.getByRole('dialog').getByRole('button', { name: 'Продолжить', exact: true }).click(); expect(writes).toEqual([]);
});

test('admin report displays the version and the same blocked/file state as the learner', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 900 });
  const { openProgressReport } = await import('../fixtures/longread-progress.js'); await openProgressReport(page);
  const status = page.getByRole('region', { name: 'Состояние прохождения' }).first(); await expect(status).toContainText('Версия 1'); await expect(status).toContainText('Файл недоступен');
  await expect(status.getByRole('button')).toHaveCount(0);
  expect(await status.evaluate((section) => section.scrollWidth <= section.clientWidth + 1)).toBe(true);
  expect(await status.evaluate((section) => section.getBoundingClientRect().right <= innerWidth)).toBe(true);
});


test('refresh recovers from a network failure and clears the stale error', async ({ page }) => {
  const server = progressReaderServer({ mode: 'free', fileUnavailable: true }); await server.attach(page);
  await page.route('**/api/v1/**/longread/published*', (route) => route.fulfill({ status: 500, json: { message: 'Synthetic failure' } }), { times: 1 });
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  const alert = page.getByRole('alert'); await expect(alert).toContainText('Не удалось выполнить действие');
  await alert.getByRole('button', { name: 'Повторить', exact: true }).click(); await expect(alert).toHaveCount(0);
});

// PR 555: the text and the colour of the Continue button, and grading the longread by one of its tests.
test('PR 555: the author names and colours the Continue button, the saved block carries both; an untouched button stays as it was', async ({ page }) => {
  const { continueEditorServer } = await import('../fixtures/longread-progress.js');
  const server = continueEditorServer();
  await server.attach(page);
  await page.locator('.lr-block-label').first().click();
  const mode = page.getByLabel('Условие продолжения');
  await expect(mode).toBeVisible();
  await expect(page.getByLabel('Цвет кнопки')).toHaveValue('primary');
  await page.getByLabel('Цвет кнопки').selectOption('danger');
  await page.getByLabel('Текст кнопки (пусто — «Продолжить»)').fill('Дальше');
  await expect.poll(() => server.writes.length).toBeGreaterThan(0);
  const content = server.writes.at(-1)!.chapters[0]!.blocks[0]!.content;
  expect(content).toMatchObject({ mode: 'correct', minViewSeconds: 30, label: 'Дальше', color: 'danger' });
  // Back to the defaults: nothing is stored for them any more.
  await page.getByLabel('Цвет кнопки').selectOption('primary');
  await page.getByLabel('Текст кнопки (пусто — «Продолжить»)').fill('');
  await expect.poll(() => { const last = server.writes.at(-1)!.chapters[0]!.blocks[0]!.content as Record<string, unknown>; return 'label' in last || 'color' in last; }).toBe(false);
  expect(server.writes.at(-1)!.chapters[0]!.blocks[0]!.content).toEqual({ mode: 'correct', minViewSeconds: 30 });
});

test('PR 555: the author grades the longread by one of its tests and the choice is saved with the settings', async ({ page }) => {
  const { continueEditorServer } = await import('../fixtures/longread-progress.js');
  const { longreadEntityId } = await import('../fixtures/longread-editor.js');
  const server = continueEditorServer();
  await server.attach(page, { entity: { placements: 1 }, beforeNavigate: async () => {
    await page.route(`**/api/v1/longreads/${longreadEntityId}/questions`, (route) => route.fulfill({ json: [{ id: '55500000-0000-4000-8000-0000000000a1', title: 'Итоговый тест', passingScore: 70, maxAttempts: 3, questions: [] }] }));
  } });
  await page.getByRole('tab', { name: 'Чтение', exact: true }).click();
  await expect(page.getByLabel('Оценивание лонгрида')).toHaveValue('none');
  await page.getByLabel('Оценивание лонгрида').selectOption('test');
  await page.getByLabel('Тест для оценки').selectOption('55500000-0000-4000-8000-0000000000a1');
  await expect.poll(() => server.writes.at(-1)?.settings?.grading).toEqual({ mode: 'test', assessmentId: '55500000-0000-4000-8000-0000000000a1' });
  await page.getByLabel('Оценивание лонгрида').selectOption('none');
  await expect.poll(() => server.writes.at(-1)?.settings?.grading).toEqual({ mode: 'none', assessmentId: null });
});
