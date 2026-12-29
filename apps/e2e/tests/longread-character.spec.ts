import { expect, test } from '@playwright/test';
import { longreadEditorServer, longreadFixture, longreadGallery } from '../fixtures/longread-editor.js';
import { longreadFileServer, mediaId } from '../fixtures/longread-files.js';

const saved = { id: mediaId(21), type: 'character' as const, schemaVersion: 1, known: true, title: null, hidden: false,
  content: { hero: 'smiley', action: 'cry', alt: 'Плачущий смайлик', trigger: 'click' } };

test('a character can no longer be added', async ({ page }) => {
  const draft = structuredClone(longreadFixture);
  draft.chapters[0]!.blocks = [];
  await longreadEditorServer(draft).attach(page);
  await page.getByRole('button', { name: /^Вставить блок на позицию / }).last().click();
  await expect(longreadGallery(page).locator('[data-block-type="image"]')).toHaveCount(1);
  await expect(longreadGallery(page).locator('[data-block-type="character"]')).toHaveCount(0);
});

test('a character saved earlier is not drawn for learners', async ({ page }) => {
  const server = await longreadFileServer().reader(page);
  server.draft.chapters[0]!.blocks = [saved];
  await page.reload();
  await expect(page.locator('.longread-reader')).toBeVisible();
  await expect(page.locator('.lr-character')).toHaveCount(0);
});
