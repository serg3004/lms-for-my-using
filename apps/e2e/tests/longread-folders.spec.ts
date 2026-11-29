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
    if (path === '/longreads' && method === 'GET') return route.fulfill({ json: state.items.map((item) => ({ ...item, createdBy: null, createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-02T00:00:00.000Z' })) });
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
    await page.getByRole('button', { name: '+ Новая папка' }).click();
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
    expect(calls.at(-1)?.body).toEqual({ action: 'delete', scope: 'longread', kind: 'folder', ids: ['training'] });
  });
});
