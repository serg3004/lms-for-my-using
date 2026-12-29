import { expect, test } from '@playwright/test';
import { publishVersion } from '../fixtures/longread-panel.js';
import { longreadEditorServer, longreadLessonId } from '../fixtures/longread-editor.js';
import { longreadFileServer, mediaId } from '../fixtures/longread-files.js';

test('block settings update the canvas immediately, persist and can be closed with Escape on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const server = longreadEditorServer();
  await server.attach(page);
  const block = page.locator('.lr-block').first();
  const trigger = block.locator('.lr-block-label');
  const panel = page.locator('#lr-block-settings, .lr-block-fields');
  await expect(block.locator('.lr-block-appearance')).toHaveCount(0);

  await trigger.focus();
  await page.keyboard.press('Enter');
  await expect(panel).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Закрыть', exact: true })).toBeFocused();
  await panel.getByText('Внешний вид блока', { exact: true }).click();
  await panel.getByLabel('Фон блока', { exact: true }).selectOption('accent');
  await panel.getByLabel('Верхний отступ').selectOption('large');
  await panel.getByRole('checkbox', { name: 'Рамка', exact: true }).check();
  const preview = block.locator('.lr-block-appearance');
  await expect(preview).toHaveAttribute('data-background', 'accent');
  await expect(preview).toHaveCSS('padding-top', '24px');
  await expect(preview).toHaveCSS('border-top-width', '1px');
  await expect.poll(() => server.snapshot().chapters[0]?.blocks[0]?.settings).toMatchObject({ background: 'accent', paddingTop: 'large', border: true });

  const bounds = await panel.locator('..').boundingBox();
  expect(bounds!.y).toBeGreaterThan(422);
  expect((await preview.boundingBox())!.y).toBeLessThan(bounds!.y);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(trigger).toBeFocused();
  await page.reload();
  await expect(preview).toHaveAttribute('data-background', 'accent');
});

test('the author sees missing-image locations after publication and can mark the image decorative', async ({ page }) => {
  const server = await longreadFileServer().editor(page);
  const trigger = page.locator('.lr-block-label').first();
  await trigger.click();
  const panel = page.locator('#lr-block-settings, .lr-block-fields');
  const alt = panel.getByLabel('Альтернативный текст', { exact: true });
  await alt.fill('');
  await expect.poll(() => server.snapshot().chapters[0]?.blocks[0]?.content.alt).toBe('');
  await page.route(`**/api/v1/lessons/${longreadLessonId}/longread/publish`, (route) => route.fulfill({ json: {
    version: 1,
    warnings: [{ code: 'missing_image_description', chapter: 'Введение', chapterIndex: 0, blockIndex: 0 }],
  } }));
  await panel.getByRole('button', { name: 'Закрыть', exact: true }).click();
  await publishVersion(page);
  await expect(page.getByText('Глава 1 «Введение», блок 1', { exact: true })).toBeVisible();

  await trigger.click();
  await alt.fill('Защитное оборудование');
  await panel.getByRole('checkbox', { name: 'Декоративное изображение' }).check();
  await expect(alt).toBeDisabled();
  await expect(page.locator('.lr-block img')).toHaveAttribute('alt', '');
  await expect.poll(() => server.snapshot().chapters[0]?.blocks[0]?.content).toMatchObject({ decorative: true, fileId: mediaId(2) });
});
