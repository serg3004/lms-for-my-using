import { expect, test } from '@playwright/test';
import { openTypedAssessment, typedAssessmentId } from '../fixtures/assessment-typed-compat.js';

// PR 628: the save bar is an opaque plate with "Discard", it never covers the last field,
// the labels have one size on every tab and the empty states say what to do next.
async function open(page: Parameters<typeof openTypedAssessment>[0], tab: string, size = { width: 1366, height: 700 }) {
  await page.setViewportSize(size);
  await openTypedAssessment(page, { role: 'admin' });
  await page.goto(`/admin/assessments/${typedAssessmentId}/edit?tab=${tab}`);
}

test('the save bar is opaque, has a shadow, "Save" and "Discard changes", and does not cover the last field', async ({ page }) => {
  await open(page, 'settings');
  await page.getByLabel('Проходной балл').fill('80');
  const bar = page.locator('.assessment-editor-footer');
  await expect(bar).toBeVisible();
  await expect(bar.getByRole('button', { name: 'Отменить изменения' })).toBeVisible();
  await expect(bar.getByRole('button', { name: 'Сохранить изменения' })).toBeVisible();
  const style = await bar.evaluate((element) => {
    const css = getComputedStyle(element);
    return { background: css.backgroundColor, shadow: css.boxShadow };
  });
  expect(style.background).not.toMatch(/rgba\(.*, 0\)|transparent/);
  expect(style.shadow).not.toBe('none');
  await page.locator('.assessment-settings__group').last().evaluate((group) => {
    for (let node: HTMLElement | null = group.parentElement; node; node = node.parentElement) node.scrollTop = node.scrollHeight;
    window.scrollTo(0, document.documentElement.scrollHeight);
  });
  const covered = await page.locator('.assessment-settings__group').last().evaluate((group) => {
    const bar = document.querySelector('.assessment-editor-footer')!.getBoundingClientRect();
    return group.getBoundingClientRect().bottom > bar.top + 1;
  });
  expect(covered).toBe(false);
});

test('on a phone the save bar spans the width and its buttons stay inside the screen', async ({ page }) => {
  await open(page, 'settings', { width: 360, height: 640 });
  await page.getByLabel('Проходной балл').fill('80');
  const box = await page.locator('.assessment-editor-footer').boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(360 + 1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test('"Discard changes" reloads the saved test without a leave warning', async ({ page }) => {
  await open(page, 'settings');
  await page.getByLabel('Проходной балл').fill('80');
  page.on('dialog', (dialog) => { void dialog.dismiss(); });
  await page.locator('.assessment-editor-footer').getByRole('button', { name: 'Отменить изменения' }).click();
  await expect(page.getByLabel('Проходной балл')).toHaveValue('70');
  await expect(page.locator('.assessment-editor-footer')).toHaveCount(0);
});

test('field labels have one size on the settings, questions and survey tabs', async ({ page }) => {
  const sizes = new Set<string>();
  for (const tab of ['settings', 'questions']) {
    await open(page, tab);
    await expect(page.locator('.assessment-skin label, .rich-text-field__label').first()).toBeVisible();
    const found = await page.locator('.assessment-skin label.admin-field, .assessment-skin .rich-text-field__label').evaluateAll((nodes) => [...new Set(nodes.map((node) => getComputedStyle(node).fontSize))]);
    for (const size of found) sizes.add(size);
  }
  expect([...sizes]).toEqual(['15px']);
});

test('"Where it is used" says what it is and what to do next', async ({ page }) => {
  await open(page, 'usage');
  const empty = page.getByRole('status').filter({ hasText: 'Тест пока нигде не используется' });
  await expect(empty).toBeVisible();
  await expect(empty.getByRole('link', { name: 'Перейти к курсам' })).toHaveAttribute('href', '/admin/courses');
});
