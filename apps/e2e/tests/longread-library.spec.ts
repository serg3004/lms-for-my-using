import { expect, test, type Page } from '@playwright/test';

type Row = { id: string; title: string; createdBy: string | null; published: boolean; archived: boolean; version: number; readers: number; completed: number; courses: { id: string; title: string }[] };
const row = (id: string, title: string, createdBy: string | null, patch: Partial<Row> = {}): Row => ({ id, title, createdBy, published: false, archived: false, version: 1, readers: 0, completed: 0, courses: [], ...patch });

/** PR 637: the library of the mockup (tabs, readers and finishers, «⋯» menu, archive, copy, templates). */
async function mock(page: Page, state: { items: Row[] }, calls: { method: string; path: string; body: unknown }[]) {
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request(), url = new URL(request.url()), path = url.pathname.replace('/api/v1', ''), method = request.method();
    if (path === '/auth/me') return route.fulfill({ json: { id: 'me', organizationId: 'org', email: 'admin@example.invalid', firstName: 'Ada', lastName: 'Admin', roles: ['admin'], status: 'active', locale: 'ru', timezone: 'UTC' } });
    if (path.endsWith('/theme')) return route.fulfill({ json: { themeSettings: {} } });
    if (path === '/library-folders' && method === 'GET') return route.fulfill({ json: { rootItemCount: state.items.length, itemCount: state.items.length, folders: [] } });
    if (path === '/courses') return route.fulfill({ json: { items: [], total: 0, page: 1, pageSize: 100 } });
    if (path === '/longreads/templates') return route.fulfill({ json: { builtIn: [{ id: 'b1', name: 'Инструктаж', description: 'Вводный', chapterCount: 3, chapterTitles: [], preview: '', accent: '#4f46e5', icon: '🦺' }], organization: [{ id: 'o1', name: 'Наш регламент', description: null, chapterCount: 2, chapterTitles: [], preview: '', createdAt: '2026-12-01T00:00:00.000Z', canDelete: true }] } });
    if (path === '/longreads' && method === 'GET') {
      calls.push({ method, path: `${path}${url.search}`, body: null });
      const scope = url.searchParams.get('scope') ?? 'all';
      const items = state.items.filter((item) => scope === 'archive' ? item.archived : !item.archived && (scope === 'mine' ? item.createdBy === 'me' : scope === 'others' ? item.createdBy !== 'me' : true))
        .map((item) => ({ ...item, folderId: null, createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-02T00:00:00.000Z' }));
      return route.fulfill({ json: { items, total: items.length, page: 1, perPage: 50, counts: { all: items.length, published: 0, draft: items.length } } });
    }
    const act = path.match(/^\/longreads\/([^/]+)\/(archive|restore|copy)$/);
    if (act && method === 'POST') {
      calls.push({ method, path, body: request.postDataJSON() });
      const item = state.items.find((entry) => entry.id === act[1])!;
      if (act[2] === 'copy') { state.items.push(row('copy-1', (request.postDataJSON() as { title: string }).title, 'me')); return route.fulfill({ json: { id: 'copy-1', title: 'copy' } }); }
      item.archived = act[2] === 'archive';
      return route.fulfill({ json: { id: item.id, archived: item.archived } });
    }
    return route.fulfill({ status: 404, json: {} });
  });
}

test('PR 637: tabs ask the server for the right part, the table shows readers and finishers', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  const calls: { method: string; path: string; body: unknown }[] = [];
  await mock(page, { items: [row('l1', 'Охрана труда', 'me', { published: true, version: 3, readers: 128, completed: 64, courses: [{ id: 'c', title: 'Адаптация' }] }), row('l2', 'Правила работы', 'other', { version: 0 }), row('l3', 'Старый курс', 'me', { archived: true })] }, calls);
  await page.goto('/admin/longreads');
  const first = page.getByRole('row', { name: /Охрана труда/ });
  await expect(first).toContainText('Мои · версия 3'); await expect(first).toContainText('Адаптация'); await expect(first).toContainText('128'); await expect(first).toContainText('50%');
  await expect(page.getByRole('row', { name: /Правила работы/ })).toContainText('Организация · без версии');
  await expect(page.getByRole('row', { name: /Старый курс/ })).toHaveCount(0);
  await page.getByRole('tab', { name: 'Мои' }).click();
  await expect(page.getByRole('row', { name: /Правила работы/ })).toHaveCount(0);
  await page.getByRole('tab', { name: 'Организация' }).click();
  await expect(page.getByRole('row', { name: /Правила работы/ })).toBeVisible();
  await page.getByRole('tab', { name: 'Архив' }).click();
  await expect(page.getByRole('row', { name: /Старый курс/ })).toContainText('В архиве');
  expect(calls.map((call) => new URL(`http://x${call.path}`).searchParams.get('scope'))).toEqual(expect.arrayContaining(['all', 'mine', 'others', 'archive']));
});

test('PR 637: the «⋯» menu copies, archives with a confirmation and restores', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  const calls: { method: string; path: string; body: unknown }[] = [];
  await mock(page, { items: [row('l1', 'Охрана труда', 'me', { published: true })] }, calls);
  await page.goto('/admin/longreads');
  const menu = () => page.locator('tr', { has: page.getByRole('link', { name: 'Охрана труда', exact: true }) }).getByRole('button', { name: /^Действия с лонгридом/ });
  await menu().click();
  await expect(page.getByRole('menuitem')).toHaveText(['Аналитика', 'Назначить и ссылка', 'Подключить в курс', 'Копия', 'Доступ…', 'Комментарии', 'История изменений', 'Переименовать', 'Обложка…', 'Сохранить как шаблон', 'В архив', 'Удалить']);
  await page.getByRole('menuitem', { name: 'Копия' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'создана' })).toBeVisible();
  expect(calls.find((call) => call.path.endsWith('/copy'))?.body).toEqual({ title: 'Копия: Охрана труда' });
  await menu().click(); await page.getByRole('menuitem', { name: 'В архив' }).click();
  const confirm = page.getByRole('dialog', { name: 'Убрать лонгрид в архив?' });
  await expect(confirm).toContainText('сохранятся');
  await confirm.getByRole('button', { name: 'В архив', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Охрана труда', exact: true })).toHaveCount(0);
  await page.getByRole('tab', { name: 'Архив' }).click();
  await page.locator('tr', { has: page.getByRole('link', { name: 'Охрана труда', exact: true }) }).getByRole('button', { name: /^Действия с лонгридом/ }).click();
  await page.getByRole('menuitem', { name: 'Вернуть из архива' }).click();
  await expect(page.getByRole('row', { name: /Охрана труда/ })).toHaveCount(0);
  expect(calls.filter((call) => call.method === 'POST').map((call) => call.path)).toEqual(['/longreads/l1/copy', '/longreads/l1/archive', '/longreads/l1/restore']);
});

test('PR 637: templates tab, create and import dialogs follow the mockup', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await mock(page, { items: [row('l1', 'Охрана труда', 'me')] }, []);
  await page.goto('/admin/longreads');
  await page.getByRole('tab', { name: 'Шаблоны' }).click();
  await expect(page.getByRole('row', { name: /Наш регламент/ })).toContainText('Шаблон организации');
  await page.getByRole('row', { name: /Инструктаж/ }).getByRole('button', { name: 'Создать из шаблона' }).click();
  const create = page.getByRole('dialog');
  await expect(create.getByRole('radio', { name: /Инструктаж/ })).toBeChecked();
  await expect(create.getByRole('button', { name: 'Создать и открыть' })).toBeVisible();
  await create.getByRole('button', { name: 'Отмена' }).click();
  await page.getByRole('button', { name: 'Импортировать лонгрид' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('tab', { name: 'Из файла' })).toHaveAttribute('aria-selected', 'true');
  await expect(dialog.getByLabel('Файл .longread')).toBeVisible();
  await dialog.getByRole('tab', { name: 'По коду' }).click();
  await expect(dialog.getByLabel('Одноразовый код')).toBeVisible();
});
