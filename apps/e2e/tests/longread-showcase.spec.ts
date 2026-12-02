import { expect, test, type Page } from '@playwright/test';
import { longreadReaderServer } from '../fixtures/longread-reader.js';

const guid = (n: number) => `59400000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const block = (n: number, type: string, content: Record<string, unknown>) => ({ id: guid(n), type, schemaVersion: 1, known: true, content, title: null, hidden: false });
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aAzsAAAAASUVORK5CYII=', 'base64');
const files = [1, 2, 3, 4].map((n) => guid(100 + n));

async function open(page: Page, blocks: ReturnType<typeof block>[]) {
  const server = longreadReaderServer({ readingOrder: 'free' });
  server.draft.chapters[0]!.blocks.push(...blocks);
  await server.attach(page, { beforeNavigate: async () => {
    await page.route(/\/files\/59400000-0000-4000-8000-0000000001\d\d\/download/, (route) => route.fulfill({ json: { url: '/pr594-image.png', expiresIn: 300, animated: false } }));
    await page.route('**/pr594-image.png', (route) => route.fulfill({ contentType: 'image/png', body: png }));
  } });
  return server;
}

test('gallery opens a picture full screen, moves with the keyboard and the carousel shows one picture at a time (PR 594)', async ({ page }) => {
  await open(page, [
    block(1, 'gallery', { layout: 'grid', perRow: 3, items: files.slice(0, 3).map((fileId, index) => ({ id: guid(10 + index), fileId, alt: `Картинка ${index + 1}`, decorative: false, caption: `Подпись ${index + 1}` })) }),
    block(2, 'gallery', { layout: 'carousel', perRow: 3, items: files.slice(0, 3).map((fileId, index) => ({ id: guid(20 + index), fileId, alt: `Слайд ${index + 1}`, decorative: false, caption: '' })) }),
  ]);
  await page.getByRole('button', { name: /Открыть картинку 2 из 3/ }).click();
  const viewer = page.getByRole('dialog', { name: 'Просмотр картинки' });
  await expect(viewer).toContainText('Подпись 2');
  await page.keyboard.press('ArrowRight');
  await expect(viewer).toContainText('Подпись 3');
  await page.keyboard.press('Escape');
  await expect(viewer).toHaveCount(0);

  const carousel = page.getByRole('group', { name: 'Галерея изображений' }).last();
  await expect(carousel.locator('.sc-slide:visible')).toHaveCount(1);
  await carousel.getByRole('button', { name: 'Далее' }).click();
  await expect(carousel.getByRole('img', { name: 'Слайд 2' })).toBeVisible();
  await carousel.getByRole('button', { name: 'Перейти к картинке 3' }).click();
  await expect(carousel.getByRole('img', { name: 'Слайд 3' })).toBeVisible();
});

test('before and after is moved by finger-sized drag and by the arrow keys (PR 594)', async ({ page }) => {
  await open(page, [block(3, 'beforeafter', { before: { fileId: files[0], alt: 'Старый узел', label: '' }, after: { fileId: files[1], alt: 'Новый узел', label: '' }, caption: '', start: 50 })]);
  const slider = page.getByRole('slider', { name: 'Граница между «до» и «после»' });
  await slider.focus(); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight');
  await expect(slider).toHaveValue('52');
  const stage = page.locator('.sc-ba-stage');
  // The stage expands when the lazy images replace their loading placeholders.
  await stage.scrollIntoViewIfNeeded();
  await expect(stage.locator('img')).toHaveCount(2);
  await stage.locator('img').evaluateAll((images) => Promise.all(images.map((image) => (image as HTMLImageElement).decode())));
  await slider.scrollIntoViewIfNeeded();
  await expect.poll(() => slider.evaluate((input) => {
    const rect = input.getBoundingClientRect();
    return document.elementFromPoint(rect.left + rect.width * 0.52, rect.top + rect.height / 2) === input;
  })).toBe(true);
  const box = (await slider.boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width * 0.52, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.8, y, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => Number(await slider.inputValue())).toBeGreaterThan(70);
  await expect(stage.getByText('До', { exact: true })).toBeVisible(); await expect(stage.getByText('После', { exact: true })).toBeVisible();
});

test('numbers end on the exact value and show it at once when motion is reduced (PR 594)', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, [block(4, 'counters', { items: [
    { id: guid(30), kind: 'number', value: 1200, max: 100, decimals: 0, prefix: '', suffix: 'шт.', label: 'Выпуск' },
    { id: guid(31), kind: 'ring', value: 75, max: 100, decimals: 0, prefix: '', suffix: '%', label: 'Качество' },
  ] })]);
  const list = page.locator('.sc-counters');
  await expect(list).toContainText('Выпуск'); await expect(list.locator('.sc-value').first()).toHaveText(/1\s200\sшт\./);
  await expect(list.locator('.sc-ring')).toHaveAttribute('stroke-dashoffset', /^\d+(\.\d+)?$/);
  await expect(list).toContainText('75% из 100');
});

test('the steps picture stays beside the steps on a wide screen and goes one after another on a phone (PR 594)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, [block(5, 'stepsimage', { side: 'end', steps: [
    { id: guid(40), title: 'Откройте вентиль', text: '', fileId: files[0], alt: 'Вентиль', decorative: false },
    { id: guid(41), title: 'Проверьте давление', text: '', fileId: files[1], alt: 'Манометр', decorative: false },
    { id: guid(42), title: 'Закройте крышку', text: '', fileId: null, alt: '', decorative: false },
  ] })]);
  const pane = page.locator('.sc-steps-pane');
  await expect(pane).toHaveCSS('position', 'sticky');
  await expect(pane.getByRole('img', { name: 'Вентиль' })).toBeVisible();
  await page.getByRole('heading', { name: 'Проверьте давление' }).locator('..').focus();
  await expect(pane.getByRole('img', { name: 'Манометр' })).toBeVisible();
  await page.setViewportSize({ width: 375, height: 800 });
  await expect(pane).toHaveCount(0);
  await expect(page.locator('.sc-step').first().getByRole('img', { name: 'Вентиль' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
