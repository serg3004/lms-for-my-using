import { expect, test, type Page } from '@playwright/test';

type Folder = { id: string; parentId: string | null; name: string; color: string; childFolderCount: number; itemCount: number; totalItemCount: number; canManage: boolean };
type Item = { id: string; title: string; folderId: string | null; published: boolean; courses: { id: string; title: string }[] };
const longread = (id: string, title: string, folderId: string | null, published = true, courses: string[] = []): Item => ({ id, title, folderId, published, courses: courses.map((name, index) => ({ id: `${id}-${index}`, title: name })) });
const folder = (id: string, name: string): Folder => ({ id, parentId: null, name, color: 'purple', childFolderCount: 0, itemCount: 0, totalItemCount: 0, canManage: true });

async function mockApi(page: Page, state: { folders: Folder[]; items: Item[] }, calls: { method: string; path: string; body: unknown }[]) {
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace('/api/v1', '');
    const method = request.method();
    if (path === '/auth/me') return route.fulfill({ json: { id: 'admin', organizationId: 'org', email: 'admin@example.invalid', firstName: 'Ada', lastName: 'Admin', roles: ['admin'], status: 'active', locale: 'ru', timezone: 'UTC' } });
    if (path.endsWith('/theme')) return route.fulfill({ json: { themeSettings: {} } });
    const url = new URL(request.url());
    if (path === '/longreads' && method === 'GET') {
      calls.push({ method, path: `${path}${url.search}`, body: null });
      const query = url.searchParams, folderId = query.get('folderId'), search = query.get('search')?.toLowerCase(), status = query.get('status'), course = query.get('courseId'), exclude = query.get('excludeCourseId');
      const matching = state.items.filter((item) => (folderId === null || (folderId === 'root' ? item.folderId === null : item.folderId === folderId)) && (!search || item.title.toLowerCase().includes(search))
        && (!course || item.courses.some((entry) => entry.id === course)) && (!exclude || !item.courses.some((entry) => entry.id === exclude)));
      const items = matching.filter((item) => !status || (status === 'published') === item.published).map((item) => ({ ...item, createdBy: null, createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-02T00:00:00.000Z' }));
      const published = matching.filter((item) => item.published).length;
      return route.fulfill({ json: { items, total: items.length, page: 1, perPage: 50, counts: { all: matching.length, published, draft: matching.length - published } } });
    }
    if (path === '/longreads/templates' && method === 'GET') return route.fulfill({ json: { builtIn: [], organization: [] } });
    if (path === '/longreads' && method === 'POST') {
      const body = request.postDataJSON() as { title: string; folderId?: string };
      calls.push({ method, path, body });
      state.items.push(longread('created', body.title, body.folderId ?? null, false));
      return route.fulfill({ json: { id: 'created', title: body.title } });
    }
    if (/^\/longreads\/[^/]+$/.test(path) && method === 'DELETE') {
      const id = path.split('/')[2]!;
      calls.push({ method, path, body: null });
      const item = state.items.find((entry) => entry.id === id);
      if (item?.courses.length) return route.fulfill({ status: 409, json: { code: 'longread_in_use', message: 'Conflict' } });
      state.items = state.items.filter((entry) => entry.id !== id);
      return route.fulfill({ json: { id } });
    }
    if (/^\/longreads\/[^/]+\/placements$/.test(path) && method === 'POST') {
      const body = request.postDataJSON() as { courseId: string; required: boolean };
      calls.push({ method, path, body });
      const id = path.split('/')[2]!;
      state.items = state.items.map((item) => (item.id === id ? { ...item, courses: [...item.courses, { id: body.courseId, title: 'Новичок' }] } : item));
      return route.fulfill({ json: { id, title: 'x', placements: [], otherCourses: 0 } });
    }
    if (path === '/courses' && method === 'GET') return route.fulfill({ json: { items: [{ id: 'c1', title: 'Новичок' }, { id: 'c2', title: 'Допуск' }], total: 2, page: 1, pageSize: 100 } });
    const direct = (id: string | null) => state.items.filter((item) => item.folderId === id).length;
    if (path === '/library-folders' && method === 'GET') {
      return route.fulfill({ json: { rootItemCount: direct(null), itemCount: state.items.length, folders: state.folders.map((item) => ({ ...item, itemCount: direct(item.id), totalItemCount: direct(item.id) })) } });
    }
    if (path === '/library-folders' && method === 'POST') {
      const body = request.postDataJSON() as { name: string; scope: string };
      calls.push({ method, path, body });
      const created = folder(`folder-${state.folders.length + 1}`, body.name);
      state.folders.push(created);
      return route.fulfill({ json: created });
    }
    if (path === '/library-folders/share-candidates') return route.fulfill({ json: [] });
    if (path === '/library-folders/bulk') {
      const body = request.postDataJSON() as { action: 'move' | 'delete'; kind: 'item' | 'folder'; ids: string[]; parentId?: string | null };
      calls.push({ method, path, body });
      if (body.action === 'move' && body.kind === 'item') state.items = state.items.map((item) => (body.ids.includes(item.id) ? { ...item, folderId: body.parentId ?? null } : item));
      if (body.action === 'delete') { state.items = state.items.map((item) => (body.ids.includes(item.folderId ?? '') ? { ...item, folderId: null } : item)); state.folders = state.folders.filter((item) => !body.ids.includes(item.id)); }
      return route.fulfill({ json: { done: body.ids.length, skipped: 0, results: body.ids.map((id) => ({ id, result: 'done' })) } });
    }
    if (/^\/library-folders\/[^/]+\/delete-impact$/.test(path)) {
      const id = path.split('/')[2]!;
      return route.fulfill({ json: { folders: 1, movedToRoot: state.items.filter((item) => item.folderId === id).map((item) => ({ id: item.id, title: item.title })) } });
    }
    return route.fulfill({ json: { items: [], total: 0, count: 0 } });
  });
}

test.describe('Longread folders (PR 550)', () => {
  test('creates a folder, moves a longread into it and deletes the folder, the longread going back to the root', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const calls: { method: string; path: string; body: unknown }[] = [];
    const state = { folders: [folder('training', 'Обучение')], items: [longread('l1', 'Охрана труда', 'training', true, ['Новичок', 'Допуск']), longread('l2', 'Скрипты звонков', null, false)] };
    await mockApi(page, state, calls);
    await page.goto('/admin/longreads');

    // The root shows the folder above the longread that lies in no folder, with its state.
    const table = page.getByRole('table');
    await expect(table.getByRole('row').nth(1)).toContainText('Обучение');
    await expect(table.getByRole('row').nth(2)).toContainText('Скрипты звонков');
    await expect(table.getByRole('row').nth(2)).toContainText('Черновик');
    await expect(page.getByText('Охрана труда')).toHaveCount(0);

    // A new folder.
    await page.getByRole('button', { name: 'Создать', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Папку…' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Название папки').fill('Адаптация');
    await dialog.getByRole('button', { name: 'Создать', exact: true }).click();
    await expect(page.getByRole('row', { name: /Адаптация/ })).toBeVisible();
    expect(calls.find((call) => call.path === '/library-folders' && call.method === 'POST')?.body).toMatchObject({ scope: 'longread', name: 'Адаптация' });

    // Move the longread into it.
    await page.getByRole('checkbox', { name: 'Выбрать лонгрид «Скрипты звонков»' }).check();
    await page.getByRole('region', { name: /Выбрано/ }).getByRole('button', { name: /Переместить/ }).click();
    await page.getByRole('dialog').getByRole('radio', { name: 'Адаптация' }).check();
    await page.getByRole('dialog').getByRole('button', { name: 'Переместить' }).click();
    await expect(page.getByText('Скрипты звонков')).toHaveCount(0);
    expect(calls.find((call) => call.path === '/library-folders/bulk')?.body).toEqual({ action: 'move', scope: 'longread', kind: 'item', ids: ['l2'], parentId: 'folder-2' });

    // Open the first folder: its longread shows the courses.
    await page.getByRole('button', { name: 'Открыть папку: Обучение' }).click();
    await expect(page).toHaveURL(/folder=training/);
    await expect(page.getByRole('row', { name: /Охрана труда/ })).toContainText('В курсах: 2');
    await page.getByRole('navigation', { name: 'Путь к папке' }).getByRole('button', { name: 'Все лонгриды' }).click();

    // Deleting a folder says what happens to its longreads.
    await page.getByRole('row', { name: /Обучение/ }).getByRole('button', { name: /Действия с папкой: Обучение/ }).click();
    await page.getByRole('menuitem', { name: 'Удалить' }).click();
    const confirm = page.getByRole('dialog');
    await expect(confirm).toContainText('Лонгриды из папки не удаляются, а переходят в корень: 1 (Охрана труда).');
    await confirm.getByRole('button', { name: 'Удалить' }).click();
    await expect(page.getByRole('row', { name: /Обучение/ })).toHaveCount(0);
    await expect(page.getByRole('row', { name: /Охрана труда/ })).toBeVisible();
    expect(calls.filter((call) => call.path === '/library-folders/bulk').at(-1)?.body).toEqual({ action: 'delete', scope: 'longread', kind: 'folder', ids: ['training'] });
  });

  test('creates a longread in the open folder, searches, filters by state and uses a longread in a course from its row', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const calls: { method: string; path: string; body: unknown }[] = [];
    const state = { folders: [folder('training', 'Обучение')], items: [longread('l1', 'Охрана труда', 'training', true, ['Допуск']), longread('l2', 'Скрипты звонков', null, false), longread('l3', 'Правила склада', null, true)] };
    await mockApi(page, state, calls);
    await page.goto('/admin/longreads');
    await expect(page.getByRole('row', { name: /Скрипты звонков/ })).toBeVisible();

    // The list is asked for the root level; the state filter shows the counts of this level.
    expect(calls.find((call) => call.path.startsWith('/longreads?'))?.path).toContain('folderId=root');
    await expect(page.getByLabel('Состояние').locator('option')).toHaveText(['Все (2)', 'Опубликованные (1)', 'Черновики (1)']);
    await page.getByLabel('Состояние').selectOption('draft');
    await expect(page.getByRole('row', { name: /Правила склада/ })).toHaveCount(0);
    await expect(page.getByRole('row', { name: /Скрипты звонков/ })).toBeVisible();
    await page.getByLabel('Состояние').selectOption('');

    // A search looks through every folder.
    await page.getByPlaceholder('Поиск').fill('охрана');
    await expect(page.getByRole('row', { name: /Охрана труда/ })).toBeVisible();
    await expect(page.getByRole('row', { name: /Скрипты звонков/ })).toHaveCount(0);
    await page.getByPlaceholder('Поиск').fill('');
    await expect(page.getByRole('row', { name: /Скрипты звонков/ })).toBeVisible();

    // Use a longread in a course from its row: courses that already use it are not offered.
    await page.getByRole('row', { name: /Скрипты звонков/ }).getByRole('button', { name: /^Действия с лонгридом/ }).click();
    await page.getByRole('menuitem', { name: 'Подключить в курс' }).click();
    const attach = page.getByRole('dialog');
    await expect(attach.getByRole('heading', { name: 'Подключить «Скрипты звонков» в курс' })).toBeVisible();
    await expect(attach.getByLabel('Курс').locator('option')).toHaveText(['Выберите курс', 'Новичок', 'Допуск']);
    await attach.getByLabel('Курс').selectOption('c1');
    await attach.getByRole('button', { name: 'Подключить в курс' }).click();
    expect(calls.find((call) => call.path.endsWith('/placements'))?.body).toEqual({ courseId: 'c1', required: true });
    await expect(page.getByRole('row', { name: /Скрипты звонков/ })).toContainText('Новичок');

    // Create a longread inside the open folder: the editor opens.
    await page.getByRole('button', { name: 'Открыть папку: Обучение' }).click();
    await page.getByRole('button', { name: 'Создать', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Лонгрид' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Название').fill('Новый материал');
    await dialog.getByRole('button', { name: 'Создать и открыть', exact: true }).click();
    await expect(page).toHaveURL(/\/admin\/longreads\/created$/);
    expect(calls.find((call) => call.method === 'POST' && call.path === '/longreads')?.body).toEqual({ title: 'Новый материал', folderId: 'training' });
  });

  test('names every filter, resets them and deletes a longread from its row after a confirmation (PR 593)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const calls: { method: string; path: string; body: unknown }[] = [];
    const state = { folders: [], items: [longread('l1', 'Охрана труда', null, true, ['Допуск']), longread('l2', 'Скрипты звонков', null, false)] };
    await mockApi(page, state, calls);
    await page.goto('/admin/longreads');
    const filters = page.getByRole('search');
    for (const name of ['Поиск лонгридов', 'Состояние', 'Курс', 'Сортировка']) await expect(filters.getByLabel(name).first()).toBeVisible();
    await expect(filters.getByRole('button', { name: 'Сбросить фильтры' })).toHaveCount(0);
    await page.getByLabel('Состояние').selectOption('draft');
    await expect(page.getByRole('row', { name: /Охрана труда/ })).toHaveCount(0);
    await filters.getByRole('button', { name: 'Сбросить фильтры' }).click();
    await expect(page.getByRole('row', { name: /Охрана труда/ })).toBeVisible();

    // A longread used in a course is refused with the reason; a free one is deleted.
    await page.getByRole('row', { name: /Охрана труда/ }).getByRole('button', { name: /^Действия с лонгридом/ }).click();
    await page.getByRole('menuitem', { name: 'Удалить лонгрид «Охрана труда»' }).click();
    let confirm = page.getByRole('dialog', { name: 'Удалить лонгрид?' });
    await expect(confirm).toContainText('Допуск');
    await confirm.getByRole('button', { name: 'Удалить', exact: true }).click();
    await expect(confirm.getByRole('alert')).toContainText('подключён к курсу');
    await confirm.getByRole('button', { name: 'Отмена' }).click();
    await page.getByRole('row', { name: /Скрипты звонков/ }).getByRole('button', { name: /^Действия с лонгридом/ }).click();
    await page.getByRole('menuitem', { name: 'Удалить лонгрид «Скрипты звонков»' }).click();
    confirm = page.getByRole('dialog', { name: 'Удалить лонгрид?' });
    await confirm.getByRole('button', { name: 'Удалить', exact: true }).click();
    await expect(page.getByRole('row', { name: /Скрипты звонков/ })).toHaveCount(0);
    expect(calls.filter((call) => call.method === 'DELETE').map((call) => call.path)).toEqual(['/longreads/l1', '/longreads/l2']);
  });

  test('keeps the list on a 360px screen without horizontal scrolling', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    const state = { folders: [folder('training', 'Обучение')], items: [longread('l2', 'Скрипты звонков с очень длинным названием для узкого экрана', null, false, ['Курс с длинным названием номер один'])] };
    await mockApi(page, state, []);
    await page.goto('/admin/longreads');
    await expect(page.getByText('Скрипты звонков с очень длинным названием для узкого экрана')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  });
});
