import { scaleLibraryServer } from '../fixtures/scale-library.js';
import { progressReaderServer, continueEditorServer, openProgressReport } from '../fixtures/longread-progress.js';
import { exerciseReaderServer, exerciseEditorServer } from '../fixtures/longread-exercises.js';
import { longreadFileServer } from '../fixtures/longread-files.js';
import { openTypedAssessment } from '../fixtures/assessment-typed-compat.js';
import { longreadPlaybackServer } from '../fixtures/longread-playback.js';
import { openLongreadEntrypoints } from '../fixtures/longread-entrypoints.js';
import { longreadCourseId } from '../fixtures/longread-editor.js';
import { openSummaryReport } from '../fixtures/session-summary-export.js';
import { longreadCompositeFixture, longreadEditorServer } from '../fixtures/longread-editor.js';
import { longreadReaderServer, openLongreadPreview } from '../fixtures/longread-reader.js';
import { openPreviewBuilder, openSheetPreview } from '../fixtures/checklist-preview.js';
import { previewSessionImportPage } from '../fixtures/session-employee-import.js';
import { managementCriterion, openManagementEdit, openManagementList, openManagementReport, openManagementWizard } from '../fixtures/session-management.js';
import { openCriterionScalePage } from '../fixtures/criterion-scales.js';
import { installManagerReportMocks } from '../fixtures/checklist-manager-report.js';
import { courseA, installCourseAnalyticsMocks, userA } from '../fixtures/course-analytics.js';
import { freshTransferState, installTransferMocks, openTransferDialog } from '../fixtures/checklist-transfer.js';
import { freshRolesState, installCustomRolesMocks } from '../fixtures/custom-roles.js';
import { freshReportState, installReportMocks } from '../fixtures/checklist-instance-report.js';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

import { AxeBuilder } from '@axe-core/playwright';
import type { Page, TestInfo } from '@playwright/test';

import { expect, test } from '../fixtures/isolated-test.js';

const organization = 'demo-company';
const password = 'Demo1234!';

type DemoRole = 'admin' | 'manager' | 'instructor' | 'mentor' | 'learner';

async function loginAs(page: Page, role: DemoRole) {
  await page.goto('/login');
  await page.locator('input[name="organizationId"]').fill(organization);
  await page.locator('input[name="email"]').fill(`${role}@demo.com`);
  await page.locator('input[name="password"]').fill(password);
  await page.locator('button[type="submit"]').click();
}

const severityOrder = ['critical', 'serious', 'moderate', 'minor', 'unknown'] as const;

async function auditAccessibility(page: Page, testInfo: TestInfo, name = 'axe-findings', include?: string) {
  // Buttons fade their colour in over 0.15 s: axe reads a colour half-way between two states as low contrast (the pending-invitation
  // 'Revoke' button showed #e14242 instead of #dc2626 on main). Let every running transition and animation end before the scan (endless decorative loops, like the helper mascot's bobbing, never end and are skipped).
  // An animation driven by scrolling (the longread's rising blocks) never ends by waiting: it is cancelled, so the scan reads the text in its final look.
  await page.evaluate(() => Promise.allSettled(document.getAnimations().filter((animation) => {
    if (animation.timeline !== document.timeline) { animation.cancel(); return false; }
    return animation.effect?.getComputedTiming().iterations !== Infinity;
  }).map((animation) => animation.finished)));
  const builder = new AxeBuilder({ page });
  if (include) builder.include(include);
  const results = await builder
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const findings = Object.fromEntries(severityOrder.map((severity) => [
    severity,
    results.violations.filter(({ impact }) => (impact ?? 'unknown') === severity),
  ]));
  const report = {
    url: page.url(),
    counts: Object.fromEntries(severityOrder.map((severity) => [severity, findings[severity].length])),
    findings,
  };
  const reportBody = JSON.stringify(report, null, 2);
  const reportPath = testInfo.outputPath('accessibility-reports', `${name}.json`);
  await mkdir(dirname(reportPath), { recursive: true });
  await writeFile(reportPath, reportBody);
  await testInfo.attach(`${name}-by-severity`, { body: reportBody, contentType: 'application/json' });

  console.log(`[axe] ${page.url()} ${severityOrder.map((severity) => `${severity}=${findings[severity].length}`).join(' ')}`);

  // Moderate findings have a zero baseline. Critical, serious, and moderate
  // violations therefore block CI; minor findings remain visible in the report.
  const blocking = results.violations.filter(({ impact }) =>
    impact === 'critical' || impact === 'serious' || impact === 'moderate');

  expect(blocking, blocking.map(({ id, impact, help, nodes }) =>
    `${impact}: ${id} — ${help}\n${nodes.map(({ target }) => `  ${target.join(' ')}`).join('\n')}`,
  ).join('\n')).toEqual([]);
}

test.describe('WCAG AA browser baseline', () => {
  for (const width of [375, 1440]) test(`typed assessment compatibility state is accessible at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 }); await openTypedAssessment(page);
    await auditAccessibility(page, testInfo, 'typed-assessment-compat');
  });
  for (const width of [375, 768, 1440]) test(`longread audio/video reader is accessible at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 }); await longreadPlaybackServer().reader(page, { direction: width === 768 ? 'rtl' : 'ltr' });
    await auditAccessibility(page, testInfo, 'longread-playback-reader');
    await page.getByRole('button', { name: 'Загрузить видео YouTube', exact: true }).click();
    await auditAccessibility(page, testInfo, 'longread-playback-embed');
  });
  for (const role of ['admin', 'instructor'] as const) for (const width of [375, 1440]) test(`${role} longread audio/video editor is accessible at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 }); await longreadPlaybackServer().editor(page, { role });
    await auditAccessibility(page, testInfo, 'longread-playback-editor');
  });
  for (const width of [375, 1440]) for (const [screen, path] of [
    ['courses', '/admin/courses'], ['course', `/admin/courses/${longreadCourseId}`], ['lessons', '/admin/lessons'],
  ] as const) {
    test(`longread settings in ${screen} are accessible at ${width}px`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      await openLongreadEntrypoints(page, { enabled: true, path });
      await expect(page.getByRole('checkbox', { name: 'Лонгриды включены для организации' })).toBeChecked();
      await auditAccessibility(page, testInfo, `longread-settings-${screen}`);
    });
  }
  for (const width of [375, 768, 1440]) {
    test(`longread media reader is accessible at ${width}px`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 900 }); await longreadFileServer().reader(page, width === 768 ? 'rtl' : 'ltr');
      await auditAccessibility(page, testInfo, 'longread-media-reader');
    });
  }
  for (const role of ['admin', 'instructor'] as const) for (const width of [375, 1440]) {
    test(`${role} longread image editor is accessible at ${width}px`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 900 }); await longreadFileServer().editor(page, { role });
      await page.getByRole('tab', { name: 'Чтение', exact: true }).click();
      await page.locator('summary').filter({ hasText: /^Обложка документа$/ }).click();
      await auditAccessibility(page, testInfo, 'longread-media-editor');
    });
  }

  for (const width of [375, 768, 1440]) {
    test(`longread published reader is accessible at ${width}px`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      await longreadReaderServer({ direction: width === 768 ? 'rtl' : 'ltr' }).attach(page);
      await auditAccessibility(page, testInfo, 'longread-reader');
    });
    test(`longread preview is accessible at ${width}px`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      const { dialog, forbiddenWrites } = await openLongreadPreview(page, { chapter: 1 });
      await expect(dialog.locator(':focus')).toHaveCount(1);
      await auditAccessibility(page, testInfo, 'longread-preview', 'dialog.admin-preview-overlay');
      expect(forbiddenWrites).toEqual([]);
    });
  }
  for (const width of [375, 1440]) {
    test(`longread editor and conflict recovery are accessible at ${width}px`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      const server = longreadEditorServer(); await server.attach(page);
      await auditAccessibility(page, testInfo, 'longread-editor');
      await page.getByRole('button', { name: 'Вставить блок на позицию 2', exact: true }).click();
      await auditAccessibility(page, testInfo, 'longread-block-gallery', 'dialog.lr-gallery');
      await page.getByRole('searchbox', { name: 'Поиск по названию' }).press('Escape');
      server.failNext(409);
      await page.getByLabel('Название главы', { exact: true }).fill('Моя глава');
      await expect(page.getByRole('alert')).toContainText('Документ изменён');
      await page.getByRole('button', { name: 'Скопировать мои правки', exact: true }).click();
      await auditAccessibility(page, testInfo, 'longread-recovery');
    });
  }
  for (const width of [375, 1440]) {
    test(`longread composite blocks are accessible at ${width}px`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      await longreadEditorServer(longreadCompositeFixture()).attach(page);
      await auditAccessibility(page, testInfo, 'longread-composite');
    });
  }
  for (const width of [375, 1440]) {
    test(`summary export actions are accessible at ${width}px`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      const data = await openSummaryReport(page);
      await expect(page.getByRole('button', { name: data.labels.xlsx, exact: true })).toBeEnabled();
      await auditAccessibility(page, testInfo, 'session-summary-export');
      data.fail(404, 'Not found');
      await page.getByRole('button', { name: data.labels.xlsx, exact: true }).click();
      await expect(page.getByRole('alert')).toBeVisible();
      await auditAccessibility(page, testInfo, 'session-summary-export-error');
    });
  }
  for (const width of [375, 1440]) {
    test(`observer sheet preview is accessible at ${width}px`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      await openPreviewBuilder(page);
      const dialog = await openSheetPreview(page);
      await expect(dialog.locator(':focus')).toHaveCount(1);
      await auditAccessibility(page, testInfo, 'observer-sheet-preview', 'dialog.admin-preview-overlay');
    });
  }
  test.describe('session management role shells (PR 360б)', () => {
    test.use({ timezoneId: 'UTC' });
    for (const role of ['instructor', 'mentor'] as const) {
      for (const width of [375, 1440]) {
        test(`${role} management list, dialogs and report are accessible at ${width}px`, async ({ page }, testInfo) => {
          test.setTimeout(60_000);
          await page.setViewportSize({ width, height: 900 });
          await openManagementList(page, role);
          await auditAccessibility(page, testInfo, 'management-list');

          const edit = await openManagementEdit(page);
          await auditAccessibility(page, testInfo, 'management-edit');
          await page.keyboard.press('Escape');
          await expect(edit).not.toBeVisible();

          const wizard = await openManagementWizard(page);
          await auditAccessibility(page, testInfo, 'management-create');
          await page.keyboard.press('Escape');
          await expect(wizard).not.toBeVisible();
          await expect(page.getByRole('button', { name: /Новая сессия/ })).toBeFocused();

          await openManagementReport(page, role);
          await auditAccessibility(page, testInfo, 'management-report-summary');
          for (const [tab, report] of [['Участники', 'participants'], ['Критерии', 'criteria'], ['История', 'history']]) {
            const button = page.getByRole('tab', { name: tab, exact: true });
            await button.focus();
            await page.keyboard.press('Enter');
            await expect(button).toHaveAttribute('aria-selected', 'true');
            if (report === 'criteria') await expect(page.getByText(managementCriterion, { exact: true })).toBeVisible();
            await auditAccessibility(page, testInfo, `management-report-${report}`);
          }
        });
      }
    }
  });

  for (const path of ['/', '/login']) {
    test(`${path} has no blocking axe violations`, async ({ page }, testInfo) => {
      await page.goto(path);
      await expect(page.locator('main')).toBeVisible();
      await auditAccessibility(page, testInfo);
    });
  }

  for (const role of ['learner', 'instructor'] as const) {
    test(`${role} criterion-scale answers are accessible`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width: 375, height: 900 });
      await openCriterionScalePage(page, role);
      await page.getByRole('radio', { name: /\bNo\b/ }).click();
      await expect(page.getByRole('radio', { name: /\bNo\b/ })).toBeChecked();
      await auditAccessibility(page, testInfo);
    });
  }

  for (const role of ['admin', 'manager', 'instructor', 'mentor'] as const) {
    test(`${role} employee session import preview is accessible`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width: 375, height: 900 });
      await previewSessionImportPage(page, role);
      await auditAccessibility(page, testInfo);
    });
  }

  const workspaces: Array<{ role: DemoRole; destination: string }> = [
    { role: 'admin', destination: '/admin' },
    { role: 'manager', destination: '/manager/dashboard' },
    { role: 'instructor', destination: '/instructor/dashboard' },
    { role: 'mentor', destination: '/mentor' },
    { role: 'learner', destination: '/learn' },
  ];

  for (const { role, destination } of workspaces) {
    test(`${role} workspace has an accessible rendered state`, async ({ page }, testInfo) => {
      await loginAs(page, role);
      await expect(page).toHaveURL(new RegExp(`${destination.replaceAll('/', '\\/')}$`));
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await auditAccessibility(page, testInfo);
    });
  }

  test('admin can access pending invitation controls on mobile', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await installCustomRolesMocks(page, freshRolesState());
    await page.route('**/api/v1/users/invitations?*', (route) => route.fulfill({ json: {
      items: [{ id: 'pending-user', firstName: 'Анна', lastName: 'Иванова', middleName: null,
        email: 'pending@example.invalid', sentAt: '2026-01-01T09:00:00Z', expiresAt: '2026-01-08T09:00:00Z',
        sendCount: 1, status: 'pending' }],
      page: 1, pageSize: 20, total: 1,
    } }));
    await page.goto('/admin/users');
    await page.getByRole('tab', { name: /^Приглашения/ }).click();
    const table = page.getByRole('table', { name: 'Ожидают входа' });
    await table.getByRole('checkbox', { name: 'Выбрать: Иванова Анна' }).check();
    await table.getByRole('button', { name: /Иванова Анна/ }).click();
    await expect(table.getByRole('button', { name: 'Отозвать' })).toBeVisible();
    await auditAccessibility(page, testInfo, 'pending-invitations');
    await table.getByRole('button', { name: 'Отозвать' }).click();
    await expect(page.getByRole('dialog', { name: 'Отозвать' })).toBeVisible();
    await auditAccessibility(page, testInfo, 'revoke-invitation', 'dialog[open]');
  });

  test('admin department tree page has an accessible rendered state', async ({ page }, testInfo) => {
    // This test does more round trips than the read-only workspace checks above (two extra
    // GETs on load, then a write to create a department before auditing) -- give it headroom
    // beyond the 30s default so CI load doesn't turn real latency into a false failure.
    test.setTimeout(60_000);
    await loginAs(page, 'admin');
    // loginAs() only submits the form; it does not wait for the post-login redirect (unlike
    // the workspace tests above, which assert the destination URL right after calling it). Without
    // this wait, goto() below can race the in-flight login and land back on /login.
    await expect(page).toHaveURL(/\/admin$/);
    await page.goto('/admin/departments');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    // The demo org has no seeded departments, so create one first -- axe should cover the
    // populated tree and the department card, not just the empty-state shell.
    await page.getByRole('button', { name: 'Подразделение верхнего уровня' }).click();
    const dialog = page.locator('dialog[open]').filter({ hasText: 'Новое подразделение' });
    await dialog.getByLabel('Название').fill(`A11y department ${Date.now()}`);
    await dialog.getByRole('button', { name: 'Создать' }).click();
    await expect(dialog).not.toBeVisible();
    await expect(page.getByRole('list', { name: 'Дерево подразделений' })).toBeVisible();

    await auditAccessibility(page, testInfo);
  });

  test('admin checklist sessions list and new-session wizard have an accessible rendered state', async ({ page }, testInfo) => {
    await loginAs(page, 'admin');
    await expect(page).toHaveURL(/\/admin$/);
    await page.goto('/admin/checklists/sessions');
    await expect(page.getByRole('heading', { name: 'Сессии' })).toBeVisible();
    await auditAccessibility(page, testInfo);

    await page.getByRole('button', { name: /Новая сессия/ }).click();
    await expect(page.getByRole('heading', { name: 'Новая сессия' })).toBeVisible();
    await auditAccessibility(page, testInfo);
  });

  test('observer eligibility settings are accessible in role and people modes', async ({ page }, testInfo) => {
    await loginAs(page, 'admin');
    await expect(page).toHaveURL(/\/admin$/);
    await page.goto('/admin/checklists/sessions');
    await page.getByRole('button', { name: 'Ещё действия', exact: true }).click();
    await page.getByRole('menuitem', { name: /Настройки/ }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('Кто может быть наблюдателем')).toBeVisible();
    await auditAccessibility(page, testInfo);
    await dialog.getByLabel('Выбор наблюдателей').selectOption('selected_users');
    await expect(dialog.getByText('Загрузка пользователей…')).not.toBeVisible();
    await auditAccessibility(page, testInfo);
  });

  test('instructor "Conduct" (mobile observer) sessions list has an accessible rendered state', async ({ page }, testInfo) => {
    // Mobile-first screen (PR 297 ADR_CHECKLIST_SESSION_OVERLAY.md) -- audit it at the phone
    // viewport it's actually designed for, not the default desktop one every other test above uses.
    // PR 319: this moved from a tab embedded in the review-queue page to its own route.
    await page.setViewportSize({ width: 375, height: 812 });
    await loginAs(page, 'instructor');
    await expect(page).toHaveURL(/\/instructor\/dashboard$/);
    await page.goto('/instructor/checklists/sessions');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await auditAccessibility(page, testInfo);
  });

  test('learner checklists page (with the "My training sessions" section) has an accessible rendered state', async ({ page }, testInfo) => {
    await loginAs(page, 'learner');
    await expect(page).toHaveURL(/\/learn$/);
    await page.goto('/learn/checklists');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await auditAccessibility(page, testInfo);
  });

  test('learner free-access checklist catalog has an accessible rendered state', async ({ page }, testInfo) => {
    await loginAs(page, 'learner');
    await expect(page).toHaveURL(/\/learn$/);
    await page.route('**/api/v1/checklists/free', (route) => route.fulfill({
      json: [
        { id: 'free-1', title: 'Открытие смены', description: 'Проверьте зал до прихода гостей.', itemCount: 12, pinned: true, coverUpdatedAt: '2026-10-27T10:00:00.000Z', activeInstanceId: null, activeInstanceStatus: null },
        { id: 'free-2', title: 'Закрытие смены', description: null, itemCount: 7, pinned: false, activeInstanceId: 'instance-2', activeInstanceStatus: 'in_progress' },
      ],
    }));
    // PR 355: the tile picture needs alternative text; the second tile uses the default illustration.
    // PR 400: the page shows the picture from the API file route through a blob: URL.
    const cover = '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#bfdbfe"/></svg>';
    await page.route('**/api/v1/checklists/free-1/cover/file', (route) => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: cover }));
    await page.goto('/learn/checklists');
    await expect(page.getByRole('heading', { name: 'Закреплённые листы' })).toBeVisible();
    await expect(page.getByRole('img', { name: /Открытие смены/ })).toHaveCount(2);
    await expect(page.getByRole('heading', { name: 'Все мои листы' })).toBeVisible();
    await auditAccessibility(page, testInfo);
  });

  for (const role of ['learner', 'manager'] as const) {
    test(`${role} assigned-observer block is accessible`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width: 375, height: 812 });
      await loginAs(page, role);
      await expect(page).toHaveURL(role === 'learner' ? /\/learn$/ : /\/manager\/dashboard$/);
      await page.route('**/api/v1/checklist-sessions/to-conduct?**', (route) => route.fulfill({ json: {
        items: [{ id: 'assigned-a11y', status: 'in_progress', checklist: { title: 'Observed checklist' }, learner: { firstName: 'Employee', lastName: 'One' }, scheduledAt: null }],
        total: 1, page: 1, pageSize: 100,
      } }));
      await page.goto(role === 'learner' ? '/learn/checklists' : '/manager/team');
      await expect(page.getByRole('region', { name: 'Сессии к проведению' })).toBeVisible();
      await auditAccessibility(page, testInfo);
    });
  }

  test('manager checklist analytics dashboard has an accessible rendered state', async ({ page }, testInfo) => {
    await loginAs(page, 'manager');
    await expect(page).toHaveURL(/\/manager\/dashboard$/);
    await page.goto('/manager/checklists');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await auditAccessibility(page, testInfo);
  });

  for (const role of ['admin', 'manager'] as const) {
    test(`${role} manager breakdown and unassigned filter are accessible`, async ({ page }, testInfo) => {
      await installManagerReportMocks(page, role);
      await page.setViewportSize({ width: 375, height: 812 });
      await page.goto(role === 'admin' ? '/admin/checklists/analytics' : '/manager/checklists');
      const section = page.locator('section[aria-labelledby="manager-checklists-managers"]');
      await expect(section.getByText('=Alice Manager', { exact: true })).toBeVisible();
      await auditAccessibility(page, testInfo);
      await page.getByLabel('Руководитель', { exact: true }).selectOption('unassigned');
      await expect(section.getByText('—', { exact: true })).toBeVisible();
      await auditAccessibility(page, testInfo);
    });
  }

  for (const [screen, path] of [
    ['list', '/admin/results/courses'], ['course', `/admin/results/courses/course/${courseA}`], ['employee', `/admin/results/courses/user/${userA}`],
  ] as const) {
    test(`course analytics ${screen} screen is accessible on a phone`, async ({ page }, testInfo) => {
      await installCourseAnalyticsMocks(page, 'admin');
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(path);
      await expect(page.getByRole('table').first()).toBeVisible();
      await auditAccessibility(page, testInfo);
    });
  }

  for (const state of ['form', 'empty', 'conflict'] as const) {
    test(`hand-over of a check window (${state}) is accessible on a phone`, async ({ page }, testInfo) => {
      const transfer = freshTransferState();
      if (state === 'empty') transfer.candidates = [];
      if (state === 'conflict') transfer.transferStatus = 409;
      await installTransferMocks(page, 'executor', transfer);
      await page.setViewportSize({ width: 390, height: 844 });
      await openTransferDialog(page);
      const dialog = page.getByRole('dialog');
      if (state === 'conflict') {
        await dialog.getByLabel('Кому передать').selectOption('anna');
        await dialog.getByRole('button', { name: 'Передать', exact: true }).click();
        await expect(dialog.getByRole('alert')).toBeVisible();
      }
      await auditAccessibility(page, testInfo);
    });
  }

  for (const status of ['in_progress', 'completed'] as const) {
    test(`filled-in sheet report (${status}) is accessible on a phone`, async ({ page }, testInfo) => {
      await installReportMocks(page, freshReportState(status));
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(status === 'completed' ? '/learn/checklists#completed' : '/learn/checklists');
      await page.getByText('Приёмка товара').click();
      await page.getByRole('button', { name: 'Предпросмотр', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Скачать PDF' })).toBeVisible();
      await auditAccessibility(page, testInfo);
    });
  }

  test('login remains accessible at 320px and 200% browser zoom', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 320, height: 812 });
    await page.goto('/login');
    const client = await page.context().newCDPSession(page);
    await client.send('Emulation.setPageScaleFactor', { pageScaleFactor: 2 });
    await expect(page.locator('main')).toBeVisible();
    await auditAccessibility(page, testInfo);
  });
});

test.describe('keyboard and focus baseline', () => {
  test('skip link moves keyboard focus to the main landmark', async ({ page }) => {
    await page.goto('/login');
    const skipLink = page.getByRole('link', { name: 'Перейти к основному содержимому' });
    await expect(skipLink).toBeVisible();

    // Start tabbing only after React has rendered the route. Pressing Tab while
    // the document shell is still empty can advance focus before the skip link
    // exists, which makes this assertion depend on application startup timing.
    await page.keyboard.press('Tab');
    await expect(skipLink).toBeFocused();
    await skipLink.press('Enter');
    await expect(page.locator('#main-content')).toBeFocused();
  });

  test('language menu and login form are operable without a pointer', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: 'RU' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('menu')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).not.toBeVisible();

    await page.locator('input[name="organizationId"]').focus();
    await page.keyboard.type(organization);
    await page.keyboard.press('Tab');
    await page.keyboard.type('learner@demo.com');
    await page.keyboard.press('Tab');
    await page.keyboard.type(password);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/learn$/);
  });

  test('mobile navigation receives focus and returns it after Escape', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await loginAs(page, 'admin');
    const openButton = page.getByRole('button', { name: 'Открыть навигацию' });
    await openButton.click();
    await expect(page.getByRole('button', { name: 'Закрыть навигацию' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(openButton).toBeFocused();
  });
});

for (const width of [375, 1440]) test(`longread exercise reader accessibility at ${width}px`, async ({ page }, testInfo) => {
  await page.setViewportSize({ width, height: 900 }); await exerciseReaderServer().attach(page);
  await auditAccessibility(page, testInfo, 'longread-exercise-reader');
});
for (const role of ['admin', 'instructor'] as const) for (const width of [375, 1440]) test(`${role} longread exercise authoring accessibility at ${width}px`, async ({ page }, testInfo) => {
  await page.setViewportSize({ width, height: 900 }); await exerciseEditorServer(3).attach(page, { role });
  await page.locator('.lr-block-label').first().click();
  await page.getByRole('button', { name: 'Изменить вопрос', exact: true }).click();
  await auditAccessibility(page, testInfo, 'longread-exercise-editor');
});

for (const width of [375, 1440]) test(`longread Continue accessibility at ${width}px`, async ({ page }, testInfo) => {
  await page.setViewportSize({ width, height: 900 }); await progressReaderServer({ fileUnavailable: true }).attach(page);
  await auditAccessibility(page, testInfo, 'longread-progress-reader');
});
for (const role of ['admin', 'instructor'] as const) for (const width of [375, 1440]) test(`${role} longread Continue editor accessibility at ${width}px`, async ({ page }, testInfo) => {
  await page.setViewportSize({ width, height: 900 }); await continueEditorServer().attach(page, { role });
  await auditAccessibility(page, testInfo, 'longread-continue-editor');
});
for (const width of [375, 1440]) test(`admin longread progress report accessibility at ${width}px`, async ({ page }, testInfo) => {
  await page.setViewportSize({ width, height: 900 }); await openProgressReport(page);
  await auditAccessibility(page, testInfo, 'longread-progress-report');
});

for (const width of [375, 1440]) for (const screen of ['list', 'detail'] as const) test(`scale library ${screen} accessibility at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 }); await scaleLibraryServer().attach(page, screen === 'detail' ? '/quality' : '');
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(result.violations.filter(({ impact }) => ['critical', 'serious', 'moderate'].includes(impact ?? ''))).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('longread reading preferences persist and chapter navigation works with a keyboard at 200% text size', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 320, height: 800 });
  const server = longreadReaderServer();
  await server.attach(page);
  const reader = page.locator('.longread-reader');
  const skip = reader.getByRole('link', { name: 'Пропустить к содержимому главы' });
  await skip.focus();
  await page.keyboard.press('Enter');
  await expect(reader.locator('[data-chapter-title]')).toBeFocused();
  const preferences = reader.getByText('Настройки чтения', { exact: true });
  await preferences.focus();
  await page.keyboard.press('Enter');
  await reader.getByLabel('Размер текста').focus();
  await page.keyboard.press('End');
  await expect(reader.getByLabel('Размер текста')).toHaveValue('200');
  await reader.getByLabel('Высокий контраст').check();
  await expect(reader).toHaveAttribute('data-theme', 'contrast');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await auditAccessibility(page, testInfo, 'longread-large-text', '.longread-reader');
  await reader.getByRole('button', { name: 'Следующая глава' }).focus();
  await page.keyboard.press('Enter');
  await expect(reader.locator('[data-chapter-title]')).toBeFocused();
  await expect(reader.locator('.ui-visually-hidden[role="status"]')).toContainText(server.draft.chapters[1]!.title);
  await page.reload();
  await preferences.click();
  await expect(reader.getByLabel('Размер текста')).toHaveValue('200');
  await expect(reader.getByLabel('Высокий контраст')).toBeChecked();
});

test('longread offers local speech controls and a transcript for video captions', async ({ page }) => {
  await page.addInitScript(() => {
    const synth = window.speechSynthesis;
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: class {
      constructor(readonly text: string) {}
    } });
    let paused = false;
    const calls: { text: string; rate: number }[] = [];
    Object.defineProperty(window, 'testSpeechCalls', { value: calls });
    Object.defineProperties(synth, {
      getVoices: { value: () => [{ lang: 'ru-RU', localService: true }] },
      speak: { value: (utterance: SpeechSynthesisUtterance) => calls.push({ text: utterance.text, rate: utterance.rate }) },
      pause: { value: () => { paused = true; } },
      resume: { value: () => { if (!paused) throw new Error('Speech is not paused'); paused = false; } },
      cancel: { value: () => { paused = false; } },
    });
  });
  const server = longreadReaderServer();
  server.draft.chapters[0]!.blocks.push({
    id: '59200000-0000-4000-8000-000000000001', schemaVersion: 1, known: true, title: null, hidden: false, type: 'video',
    content: { source: 'url', url: 'https://example.org/demo.mp4', transcript: { kind: 'vtt', text: 'WEBVTT\n\n00:00:00.000 --> 00:00:01.000\nТекст субтитров' } },
  });
  await page.route('https://example.org/demo.mp4', (route) => route.abort());
  await server.attach(page);
  const reader = page.locator('.longread-reader');
  await reader.getByText('Расшифровка', { exact: true }).click();
  await expect(reader.getByText('Текст субтитров', { exact: true })).toBeVisible();
  await expect(reader.locator('video track')).toHaveAttribute('kind', 'captions');
  await reader.getByText('Прослушать главу', { exact: true }).click();
  await reader.getByRole('button', { name: 'Начать прослушивание' }).click();
  await reader.getByRole('button', { name: 'Приостановить чтение' }).click();
  await reader.getByRole('button', { name: 'Продолжить чтение' }).click();
  await reader.getByLabel('Скорость чтения', { exact: true }).selectOption('1.5');
  await expect.poll(() => page.evaluate(() => Reflect.get(window, 'testSpeechCalls'))).toEqual([
    { text: expect.stringContaining(server.draft.chapters[0]!.title), rate: 1 },
    { text: expect.stringContaining(server.draft.chapters[0]!.title), rate: 1.5 },
  ]);
});
