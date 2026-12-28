import { AxeBuilder } from '@axe-core/playwright';
import { expect, request as playwrightRequest, test, type Page } from '@playwright/test';

import { loginAsDemoAdmin } from '../fixtures/admin-login.js';

const API = 'http://127.0.0.1:3000/api/v1';

/** An empty sheet and an empty test of the test's own. */
async function ownMaterials(stamp: number) {
  const api = await playwrightRequest.newContext();
  const credentials = { organizationId: 'demo-company', email: 'admin@demo.com', password: 'Demo1234!' };
  let login = await api.post(`${API}/auth/login`, { data: credentials });
  for (let attempt = 0; attempt < 5 && login.status() === 429; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 15_000));
    login = await api.post(`${API}/auth/login`, { data: credentials });
  }
  expect(login.ok(), await login.text()).toBeTruthy();
  const session = ((await login.json()).data ?? await login.json()) as { accessToken: string; user: { organizationId: string } };
  const headers = { Authorization: `Bearer ${session.accessToken}` };
  const id = async (path: string, data: object) => {
    const created = await api.post(`${API}${path}`, { headers, data: { organizationId: session.user.organizationId, ...data } });
    expect(created.ok(), await created.text()).toBeTruthy();
    return (((await created.json()).data ?? await created.json()) as { id: string }).id;
  };
  const sheet = await id('/checklists', { title: `E2E инструменты ${stamp}` });
  const quiz = await id('/assessments', { title: `E2E инструменты ${stamp}`, slug: `e2e-tools-${stamp}` });
  await api.dispose();
  return { sheet, quiz };
}

async function accessible(page: Page) {
  const scan = await new AxeBuilder({ page }).include('dialog[open]').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(scan.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) }))).toEqual([]);
}

/** Stage 28.11, part 1б: templates, export, search of actions and emoji in the studio editors. */
test('the studio editors take templates, give a copy, find actions and put emoji', async ({ page }) => {
  test.setTimeout(150_000);
  const { sheet, quiz } = await ownMaterials(Date.now());
  await loginAsDemoAdmin(page);

  await page.goto(`/admin/checklists?checklistId=${sheet}`);
  const structure = page.getByRole('complementary', { name: 'Панель добавления' }).getByRole('listitem');
  await page.getByRole('button', { name: 'Шаблоны' }).click();
  const templates = page.getByRole('dialog', { name: 'Шаблоны' });
  await accessible(page);
  await templates.getByRole('button', { name: /Открытие смены/ }).click();
  await expect(templates).toBeHidden();
  // Two sections and five items.
  await expect(structure).toHaveCount(7);

  await page.keyboard.press('Control+k');
  const search = page.getByRole('dialog', { name: 'Поиск по всему' });
  await search.getByRole('option', { name: 'Добавить: Пункт', exact: true }).click();
  await expect(structure).toHaveCount(8);

  const name = page.getByRole('textbox', { name: 'Название', exact: true }).first();
  await name.click();
  await page.keyboard.press('End');
  await page.getByRole('button', { name: 'Эмодзи' }).click();
  await accessible(page);
  await page.getByRole('dialog', { name: 'Эмодзи' }).getByRole('button', { name: '😀' }).click();
  await expect(name).toContainText('😀');

  await page.getByRole('button', { name: 'Экспорт' }).click();
  const exported = page.getByRole('dialog', { name: 'Экспорт' });
  await accessible(page);
  await expect(exported.getByRole('textbox', { name: 'Содержимое в формате JSON' })).toHaveValue(/"format": "lms-checklist"[\s\S]*Аварийные выходы свободны/);
  await exported.getByRole('button', { name: 'Закрыть' }).click();

  await page.goto(`/admin/assessments/${quiz}/edit`);
  await page.getByRole('button', { name: 'Шаблоны' }).click();
  await page.getByRole('dialog', { name: 'Шаблоны' }).getByRole('button', { name: /Инструктаж по безопасности/ }).click();
  await expect(page.getByRole('dialog', { name: 'Шаблоны' })).toBeHidden();
  await page.getByRole('button', { name: 'Экспорт' }).click();
  const source = page.getByRole('dialog', { name: 'Экспорт' }).getByRole('textbox', { name: 'Содержимое в формате JSON' });
  await expect(source).toHaveValue(/Что сделать первым, если вы увидели пожар\?/);
  // Loading the copy back doubles the questions.
  await page.getByRole('dialog', { name: 'Экспорт' }).getByRole('button', { name: 'Загрузить' }).click();
  await page.getByRole('button', { name: 'Экспорт' }).click();
  expect(((await source.inputValue()).match(/"type":/g) ?? []).length).toBeGreaterThanOrEqual(6);
});

/** A longread of the test's own, with the longread feature switched on for the demo organization. */
async function ownLongread(stamp: number) {
  const api = await playwrightRequest.newContext();
  const credentials = { organizationId: 'demo-company', email: 'admin@demo.com', password: 'Demo1234!' };
  let login = await api.post(`${API}/auth/login`, { data: credentials });
  for (let attempt = 0; attempt < 5 && login.status() === 429; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 15_000));
    login = await api.post(`${API}/auth/login`, { data: credentials });
  }
  const session = ((await login.json()).data ?? await login.json()) as { accessToken: string; user: { organizationId: string } };
  const { PrismaClient } = await import('@prisma/client');
  const prisma = new PrismaClient();
  try { await prisma.organization.update({ where: { id: session.user.organizationId }, data: { longreadEnabled: true } }); } finally { await prisma.$disconnect(); }
  const created = await api.post(`${API}/longreads`, { headers: { Authorization: `Bearer ${session.accessToken}` }, data: { title: `E2E фильм ${stamp}` } });
  expect(created.ok(), await created.text()).toBeTruthy();
  const { id } = ((await created.json()).data ?? await created.json()) as { id: string };
  await api.dispose();
  return id;
}

/** Stage 28.11, part 1б: the head of a longread takes a template, plays it as a video and builds a checklist. */
test('a longread takes a template, plays as a video and becomes a checklist', async ({ page }) => {
  test.setTimeout(150_000);
  const id = await ownLongread(Date.now());
  // A scene fades in; with reduced motion the accessibility scan sees its final colours.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await loginAsDemoAdmin(page);
  await page.goto(`/admin/longreads/${id}`);

  await page.getByRole('button', { name: 'Шаблоны', exact: true }).click();
  await page.getByRole('tabpanel').getByRole('button', { name: 'Правила безопасности' }).click();

  // The head buttons fit a phone.
  await page.setViewportSize({ width: 375, height: 700 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  await page.setViewportSize({ width: 1280, height: 720 });

  await page.getByRole('button', { name: 'Видео из лонгрида' }).click();
  const film = page.getByRole('dialog', { name: 'Видео из лонгрида' });
  await accessible(page);
  await film.getByRole('checkbox', { name: 'Озвучка голосом' }).uncheck();
  await film.getByRole('button', { name: 'Смотреть' }).click();
  await expect(film.getByRole('status')).toContainText('Сцена 1 из');
  await film.getByRole('button', { name: 'Дальше' }).click();
  await film.getByRole('button', { name: 'Дальше' }).click();
  await film.getByRole('button', { name: 'Пауза' }).click();
  await expect(film.getByRole('status')).toContainText('Сцена 3 из');
  await accessible(page);
  await page.setViewportSize({ width: 375, height: 700 });
  expect(await film.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
  await page.setViewportSize({ width: 1280, height: 720 });
  await film.getByRole('button', { name: 'Закрыть' }).click();
  await expect(film).toBeHidden();

  await page.getByRole('button', { name: 'Авто-сборка' }).click();
  const auto = page.getByRole('dialog', { name: 'Авто-сборка' });
  await accessible(page);
  await auto.getByRole('button', { name: /Собрать чек-лист/ }).click();
  await expect(page).toHaveURL(/\/admin\/checklists\?checklistId=/);
});

/** Stage 28.11, part 1б: a reaction block is put into a longread, published and pressed by a reader. */
test('a reader presses a reaction and it is kept', async ({ page }) => {
  test.setTimeout(150_000);
  const id = await ownLongread(Date.now());
  await loginAsDemoAdmin(page);
  await page.goto(`/admin/longreads/${id}`);
  page.setDefaultTimeout(20_000);
  await page.getByRole('button', { name: 'Добавить блок' }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Реакция', exact: true }).click();
  await expect(page.getByText('Сохранено', { exact: true })).toBeVisible({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Опубликовать версию' }).click();
  const confirm = page.getByRole('dialog').getByRole('button', { name: /Опубликовать/ });
  await confirm.click();
  await expect(page.getByRole('dialog')).toBeHidden({ timeout: 30_000 });

  await page.goto(`/learn/longreads/${id}`);
  const reaction = page.getByRole('group', { name: 'Как вам этот раздел?' });
  await reaction.getByRole('button', { name: '👍' }).click();
  await expect(reaction.getByRole('button', { name: /👍/ })).toContainText('1');
  await page.reload();
  await expect(reaction.getByRole('button', { name: /👍/ })).toHaveAttribute('aria-pressed', 'true');
  const scan = await new AxeBuilder({ page }).include('.lv-reaction').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(scan.violations.map(({ id }) => id)).toEqual([]);
  await page.screenshot({ path: 'test-results/reaction.png' });
});

/** Stage 28.11, part 1б: the level and badges of a person open from the studio. */
test('the studio shows the level and badges', async ({ page }) => {
  await loginAsDemoAdmin(page);
  await page.goto('/admin/assessments');
  const { quiz } = await ownMaterials(Date.now());
  await page.goto(`/admin/assessments/${quiz}/edit`);
  await page.getByRole('button', { name: 'Достижения' }).click();
  const dialog = page.getByRole('dialog', { name: 'Достижения' });
  await expect(dialog).toContainText(/Уровень \d/);
  await expect(dialog.getByRole('listitem')).toHaveCount(8);
  await accessible(page);
  await page.screenshot({ path: 'test-results/achievements.png' });
  await page.setViewportSize({ width: 375, height: 700 });
  expect(await dialog.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
});
