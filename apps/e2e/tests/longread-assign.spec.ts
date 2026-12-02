import { expect, test, type Page } from '@playwright/test';
import { longreadEditorServer, longreadEntityId, longreadFixture } from '../fixtures/longread-editor.js';

const token = 'k'.repeat(43);
const dueLocal = '2030-01-02T10:00';

// PR 552: giving a longread to people, the link with its QR code, "my materials" and the standalone reader.
test('PR 552: the author gives a longread to a person with a due date and opens a link with a QR code, without horizontal scroll at 360 px', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  const calls: { method: string; path: string; body: unknown }[] = [];
  const assigned: { userId: string; name: string; dueAt: string; status: string }[] = [];
  let linkEnabled = false;
  const server = longreadEditorServer({ ...structuredClone(longreadFixture), longreadId: longreadEntityId });
  await server.attach(page, {
    entity: { placements: 1 },
    beforeNavigate: async () => {
      await page.route(`**/api/v1/longreads/${longreadEntityId}/assignments`, async (route) => {
        const request = route.request();
        if (request.method() === 'POST') {
          const body = request.postDataJSON() as { dueAt: string; target: string; targetId: string };
          calls.push({ method: 'POST', path: 'assignments', body });
          assigned.push({ userId: body.targetId, name: 'Сотрудников Алексей', dueAt: body.dueAt, status: 'not_started' });
          return route.fulfill({ json: { assigned: 1, changed: 1 } });
        }
        return route.fulfill({ json: { linkEnabled, items: assigned } });
      });
      await page.route(`**/api/v1/longreads/${longreadEntityId}/link`, async (route) => {
        linkEnabled = route.request().method() === 'POST';
        calls.push({ method: route.request().method(), path: 'link', body: null });
        return route.fulfill({ json: { token: linkEnabled ? token : null } });
      });
      await page.route('**/api/v1/users?*', (route) => route.fulfill({ json: { items: [{ id: 'user-1', firstName: 'Алексей', lastName: 'Сотрудников', email: 'a@example.invalid' }], total: 1, page: 1, pageSize: 100 } }));
    },
  });
  await page.getByRole('button', { name: 'Назначить и ссылка', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Пока никому не назначено.');
  await dialog.getByLabel('Получатель').selectOption('user-1');
  await dialog.getByLabel('Срок').fill(dueLocal);
  await dialog.getByRole('button', { name: 'Назначить', exact: true }).click();
  await expect(dialog).toContainText('Назначено сотрудникам: 1');
  await expect(dialog.getByRole('listitem')).toContainText('Сотрудников Алексей');
  expect(calls[0]).toMatchObject({ method: 'POST', path: 'assignments', body: { target: 'user', targetId: 'user-1', dueAt: new Date(dueLocal).toISOString() } });

  await dialog.getByRole('button', { name: 'Создать новую ссылку', exact: true }).click();
  await expect(dialog.getByLabel('Ссылка на лонгрид')).toHaveValue(new RegExp(`/learn/longreads/${longreadEntityId}\\?token=${token}$`));
  await expect(dialog.getByRole('img', { name: 'Скачать QR-код' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await dialog.getByRole('button', { name: 'Отозвать ссылку', exact: true }).click();
  await expect(dialog.getByRole('img', { name: 'Скачать QR-код' })).toHaveCount(0);
  await expect(dialog).toContainText('Ссылка отозвана.');
});

async function learnerApi(page: Page, options: { hasAccess: boolean }) {
  const reads: string[] = [], writes: string[] = [];
  const doc = (lessonId: string | null) => ({
    lessonId, version: 1, preview: false, schemaVersion: 1,
    settings: { readingOrder: 'free', requiredChapters: 0, direction: 'ltr', allowCopy: true, tableOfContents: 'expanded' },
    chapters: [{ title: 'Единственная глава', anchor: 'only', blocks: [{ id: '38600000-0000-4000-8000-000000000001', type: 'paragraph', schemaVersion: 1, content: { runs: [{ text: 'Текст самостоятельного лонгрида' }] } }] }],
    navigation: { chapter: 'only', headingIndex: null, previousAnchor: null, nextAnchor: null, allowedAnchors: ['only'] },
  });
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url()), path = url.pathname.replace('/api/v1', ''), method = route.request().method();
    if (path === '/auth/me') return route.fulfill({ json: { id: 'learner', organizationId: 'org', email: 'learner@example.invalid', firstName: 'Алексей', lastName: 'Сотрудников', roles: ['learner'], locale: 'ru', timezone: 'UTC', status: 'active' } });
    if (path.endsWith('/theme')) return route.fulfill({ json: { themeSettings: {} } });
    if (path === '/notifications/unread-count') return route.fulfill({ json: { count: 0 } });
    if (path === '/longreads/standalone/mine') return route.fulfill({ json: [{ longreadId: longreadEntityId, title: 'Безопасная работа', dueAt: '2030-01-02T10:00:00.000Z', status: 'not_started' }] });
    if (path === '/assessments/standalone/mine') return route.fulfill({ json: [{ assessment: { id: 't1', title: 'Тест по пожарной безопасности', courseId: null, mode: 'quiz', maxAttempts: null, passingScore: 70 }, dueAt: '2030-01-01T10:00:00.000Z', questionCount: 3, attemptsUsed: 0, lastCompletedAttemptId: null, bestPercentage: null, completed: false }] });
    if (path === `/longreads/${longreadEntityId}/standalone/access`) return options.hasAccess ? route.fulfill({ json: { allowed: true, title: 'Безопасная работа' } }) : route.fulfill({ status: 404, json: { message: 'Not found' } });
    if (path === `/longreads/${longreadEntityId}/link/open`) { writes.push(`open ${(route.request().postDataJSON() as { token: string }).token}`); return route.fulfill({ json: { allowed: true, title: 'Безопасная работа' } }); }
    if (path === `/longreads/${longreadEntityId}/published`) { reads.push(path); return route.fulfill({ json: doc(null) }); }
    if (path === `/longreads/${longreadEntityId}/position` && method === 'PUT') { writes.push('position'); return route.fulfill({ json: doc(null) }); }
    if (path.startsWith('/lessons/')) return route.fulfill({ status: 404, json: { message: 'A standalone longread is not read through a lesson' } });
    return route.fulfill({ status: 404, json: { message: 'Unknown synthetic route' } });
  });
  return { reads, writes };
}

test('PR 552: an employee sees the longread and the test given to them in "My materials", nearest due date first, and reads the longread on its own', async ({ page }) => {
  const server = await learnerApi(page, { hasAccess: true });
  await page.goto('/learn/materials');
  await expect(page.getByRole('heading', { level: 1, name: 'Мои материалы' })).toBeVisible();
  const rows = page.getByRole('row');
  await expect(rows.nth(1)).toContainText('Тест по пожарной безопасности');
  await expect(rows.nth(2)).toContainText('Безопасная работа');
  await expect(rows.nth(2)).toContainText('Лонгрид');
  await page.getByRole('link', { name: 'Безопасная работа', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/learn/longreads/${longreadEntityId}$`));
  await expect(page.getByRole('heading', { level: 1, name: 'Безопасная работа' })).toBeVisible();
  await expect(page.getByText('Текст самостоятельного лонгрида')).toBeVisible();
  await expect(page.getByRole('link', { name: '← Мои материалы' })).toBeVisible();
  expect(server.writes).toContain('position');
});

test('PR 552: opening the link signs the person in to that longread; without access the page says it is not available', async ({ page }) => {
  const server = await learnerApi(page, { hasAccess: true });
  await page.goto(`/learn/longreads/${longreadEntityId}?token=${token}`);
  await expect(page.getByText('Текст самостоятельного лонгрида')).toBeVisible();
  expect(server.writes[0]).toBe(`open ${token}`);

  const denied = await page.context().newPage();
  await learnerApi(denied, { hasAccess: false });
  await denied.goto(`/learn/longreads/${longreadEntityId}`);
  await expect(denied.getByText('Этот лонгрид вам недоступен', { exact: false })).toBeVisible();
  await expect(denied.getByText('Текст самостоятельного лонгрида')).toHaveCount(0);
});

test('PR 595: an administrator creates a rule, checks its history and disables it at 360 px', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  const server = longreadEditorServer({ ...structuredClone(longreadFixture), longreadId: longreadEntityId });
  await server.attach(page, {
    entity: { placements: 1 },
    beforeNavigate: async () => {
      const api = `**/api/v1/longreads/${longreadEntityId}`;
      await page.route(`${api}/assignments`, (route) => route.fulfill({ json: { items: [], linkEnabled: false } }));
      await page.route('**/api/v1/users?*', (route) => route.fulfill({ json: { items: [], total: 0 } }));
      await page.route(`${api}/access-settings`, (route) => route.fulfill({ json: {
        rules: [], departments: [{ id: 'dept-1', name: 'Безопасность' }], groups: [],
        catalog: { catalogListed: false, catalogDescription: null, catalogCoverUrl: null, catalogDueDays: 30 },
      } }));
      await page.route(`${api}/assignment-rules`, (route) => {
        expect(route.request().postDataJSON()).toEqual({ target: 'department', targetId: 'dept-1', dueDays: 7 });
        return route.fulfill({ json: { id: 'rule-1' } });
      });
      await page.route(`${api}/assignment-rules/rule-1/history?page=1`, (route) => route.fulfill({ json: {
        items: [{ userId: 'user-1', name: 'Алексей Сотрудников', assignedAt: '2030-01-01T10:00:00Z' }], hasNext: false,
      } }));
      await page.route(`${api}/assignment-rules/rule-1`, (route) => {
        expect(route.request().method()).toBe('PATCH');
        expect(route.request().postDataJSON()).toEqual({ enabled: false });
        return route.fulfill({ json: { enabled: false } });
      });
    },
  });
  await page.getByRole('button', { name: 'Назначить и ссылка', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByText('Управление доступом', { exact: true }).click();
  const form = dialog.locator('form').filter({ has: page.getByRole('button', { name: 'Добавить правило' }) });
  await form.getByLabel('Получатель').selectOption('dept-1');
  await form.getByLabel('Срок в днях с даты назначения').fill('7');
  await form.getByRole('button', { name: 'Добавить правило' }).click();
  await dialog.getByRole('button', { name: 'Журнал назначений' }).click();
  await expect(dialog.getByText('Алексей Сотрудников', { exact: false })).toBeVisible();
  await dialog.getByRole('button', { name: 'Выключить' }).click();
  await expect(dialog.getByRole('button', { name: 'Включить' })).toBeVisible();
  expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
});

test('PR 595: catalog enrollment refreshes My materials and shows the assignment source', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await learnerApi(page, { hasAccess: true });
  let enrolled = false;
  await page.route('**/api/v1/longreads/standalone/catalog', (route) => route.fulfill({ json: [{
    id: longreadEntityId, title: 'Справочник сотрудника', catalogDescription: 'Инструкции первого дня',
    catalogCoverUrl: null, catalogDueDays: 7,
  }] }));
  await page.route(`**/api/v1/longreads/${longreadEntityId}/catalog/enroll`, (route) => {
    expect(route.request().method()).toBe('POST');
    enrolled = true;
    return route.fulfill({ json: { enrolled: true } });
  });
  await page.route('**/api/v1/longreads/standalone/mine', (route) => route.fulfill({ json: enrolled ? [{
    longreadId: longreadEntityId, title: 'Справочник сотрудника', source: 'catalog', dueAt: '2030-01-02T10:00:00.000Z', status: 'not_started',
  }] : [] }));
  await page.goto('/learn/materials');
  await page.getByText('Каталог лонгридов', { exact: true }).click();
  await expect(page.getByText('Инструкции первого дня')).toBeVisible();
  await page.getByRole('button', { name: 'Записаться', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Справочник сотрудника', exact: true })).toBeVisible();
  await expect(page.getByText('«Справочник сотрудника» добавлен в «Мои материалы».')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(page.getByText('Из каталога', { exact: true })).toBeVisible();
});
