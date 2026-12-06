import { expect, test } from '@playwright/test';
import { addLongreadBlock, longreadEditorServer, longreadFixture } from '../fixtures/longread-editor.js';
import { longreadFileServer, mediaId } from '../fixtures/longread-files.js';

test('a character and an action can be chosen directly in the editor', async ({ page }) => {
  const draft = structuredClone(longreadFixture);
  draft.chapters[0]!.blocks = [];
  const server = longreadEditorServer(draft);
  await server.attach(page);
  await addLongreadBlock(page, 'character');
  await page.getByRole('button', { name: 'Сотрудник в каске', exact: true }).click();
  await page.getByRole('button', { name: 'Плачет', exact: true }).click();
  await expect(page.locator('.lr-canvas .lr-character[data-action=cry] svg')).toHaveAccessibleName('Сотрудник в каске');
  await expect.poll(() => server.snapshot().chapters[0]!.blocks[0]?.content).toMatchObject({ hero: 'worker', action: 'cry', alt: 'Сотрудник в каске' });
});

test('characters keep their frame in reduced motion and print', async ({ page }) => {
  const server = await longreadFileServer().reader(page);
  server.draft.settings.allowPrint = true;
  server.draft.chapters[0]!.blocks = [{ id: mediaId(21), type: 'character', schemaVersion: 1, known: true, title: null, hidden: false,
    content: { hero: 'smiley', action: 'cry', alt: 'Плачущий смайлик', trigger: 'click' } }];
  await page.reload();
  const figure = page.locator('.lr-character');
  await figure.scrollIntoViewIfNeeded();
  await expect(figure.locator('svg')).toHaveAccessibleName('Плачущий смайлик');
  await expect(figure).toHaveAttribute('data-playing', 'false');
  await figure.getByRole('button').click();
  const tears = figure.locator('.lrc-tears');
  await expect(tears).toHaveCSS('animation-name', 'lrc-tears');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(tears).toHaveCSS('animation-name', 'none');
  await expect(figure.locator('svg')).toBeVisible();
  await page.emulateMedia({ media: 'print', reducedMotion: 'no-preference' });
  await expect(tears).toHaveCSS('animation-name', 'none');
  await expect(figure.locator('svg')).toBeVisible();
});
