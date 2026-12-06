import type { Page } from '@playwright/test';

/** PR 639: the «Ещё» menu of the editor header holds translations, access, collaboration, exchange, templates and «where used». */
export async function openMore(page: Page, item: string) {
  await page.getByRole('button', { name: 'Ещё: переводы, доступ, совместная работа, обмен', exact: true }).click();
  await page.getByRole('menuitem', { name: item, exact: true }).click();
}

type Check = { ok: boolean; reasons: { code: string; message?: string }[]; warnings: unknown[]; incompleteLanguages?: unknown[] };

/** Publishing now goes through a window that shows the check first. Pass `null` to talk to a real API, or the check answer to mock. */
export async function publishVersion(page: Page, check: Check | null = { ok: true, reasons: [], warnings: [] }) {
  if (check) await page.route('**/api/v1/**/publish-check', (route) => route.fulfill({ json: check }));
  await page.getByRole('button', { name: 'Опубликовать версию', exact: true }).click();
  await page.getByRole('dialog', { name: 'Публикация лонгрида' }).getByRole('button', { name: 'Опубликовать', exact: true }).click();
}
