import { fakeRecorder } from '../fixtures/checklist-voice.js';
import { fakeRecognition, openReviewVoice } from '../fixtures/checklist-review-voice.js';
import { answerSetServer, openFeedbackBuilder, openFeedbackConduct } from '../fixtures/checklist-feedback.js';
import { scaleLibraryServer } from '../fixtures/scale-library.js';
import { progressReaderServer, continueEditorServer, openProgressReport } from '../fixtures/longread-progress.js';
import { exerciseReaderServer, exerciseEditorServer } from '../fixtures/longread-exercises.js';
import { longreadFileServer } from '../fixtures/longread-files.js';
import { openTypedAssessment } from '../fixtures/assessment-typed-compat.js';
import { longreadPlaybackServer } from '../fixtures/longread-playback.js';
import { openLongreadEntrypoints } from '../fixtures/longread-entrypoints.js';
import { longreadCourseId } from '../fixtures/longread-editor.js';
import { openPreviewBuilder, openSheetPreview, previewSheet } from '../fixtures/checklist-preview.js';
import { longreadCompositeFixture, longreadEditorServer } from '../fixtures/longread-editor.js';
import { longreadReaderServer, openLongreadPreview } from '../fixtures/longread-reader.js';
import { sessionReportFixture } from '../fixtures/session-report.js';
import { previewSessionImportPage } from '../fixtures/session-employee-import.js';
import { openManagementEdit, openManagementList, openManagementReport, openManagementWizard } from '../fixtures/session-management.js';
import { openCriterionScalePage } from '../fixtures/criterion-scales.js';
import { installManagerReportMocks, reportManagerA } from '../fixtures/checklist-manager-report.js';
import { installSheetAnalyticsMocks, placesMode, sheetA } from '../fixtures/checklist-sheet-analytics.js';
import { installAnalyticsUserFieldMocks } from '../fixtures/analytics-user-fields.js';
import { installCourseAnalyticsMocks, courseA, userA } from '../fixtures/course-analytics.js';
import { GOOD_CODE, openPublicPage } from '../fixtures/checklist-public-page.js';
import { freshTransferState, installTransferMocks, openTransferDialog } from '../fixtures/checklist-transfer.js';
import { freshReportState, installReportMocks } from '../fixtures/checklist-instance-report.js';
import { freshRolesState, installCustomRolesMocks, registrar } from '../fixtures/custom-roles.js';
import { importFileCsv, installUsersImportMocks } from '../fixtures/users-import.js';
import { installLoginJournalMocks, journalUserId } from '../fixtures/login-journal.js';
import { badgeToken, installBadgeMocks, newBadgeState } from '../fixtures/badge.js';
import { installEmployeeCardMocks } from '../fixtures/employee-card.js';
import { installIdentityMocks, sampleActivationQr } from '../fixtures/identity-activation.js';
import { installUserFieldsMocks } from '../fixtures/user-fields.js';
import { installUserBulkMocks } from '../fixtures/user-bulk-actions.js';
import { installUserProfileMocks } from '../fixtures/user-profile.js';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { showChecklistsAsTable } from '../fixtures/table-view.js';

const widths = [320, 375, 768, 1024, 1280, 1440] as const;
const height = 900;

for (const width of [390, 1280]) test(`pending invitations are responsive at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  await installAdminMocks(page);
  await page.route('**/api/v1/users/invitations?*', (route) => route.fulfill({
    json: {
      items: [
        { id: 'invited', firstName: 'Айгуль', lastName: 'Каримова', middleName: null, email: 'aigul@example.invalid',
          sentAt: '2026-01-14T09:00:00Z', expiresAt: '2026-01-21T09:00:00Z', sendCount: 2, status: 'pending' },
        { id: 'expired', firstName: 'Иван', lastName: 'Новиков', middleName: null, email: 'ivan@example.invalid',
          sentAt: '2026-01-01T09:00:00Z', expiresAt: '2026-01-08T09:00:00Z', sendCount: 1, status: 'expired' },
      ],
      page: 1, pageSize: 20, total: 2,
    },
  }));
  await page.goto('/admin/users');
  await page.getByRole('tab', { name: /^Приглашения/ }).click();
  const table = page.getByRole('table', { name: 'Ожидают входа' });
  await table.getByRole('checkbox', { name: 'Выбрать: Каримова Айгуль' }).check();
  if (width === 390) await table.getByRole('button', { name: /Каримова Айгуль/ }).click();
  await expect(table.getByRole('button', { name: 'Продлить на 7 дней' })).toBeVisible();
  expect(await table.evaluate((element) => element.scrollWidth <= element.parentElement!.clientWidth + 1)).toBe(true);
  await expectNoPageOverflow(page);
  await expectVisualMatch(page, `pending-invitations-${width}`, false, { maxDiffPixels: 3000 });
});

for (const width of [390, 1280]) test(`hand-over of a check dialog is responsive at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height }); await installTransferMocks(page, 'executor', freshTransferState());
  await openTransferDialog(page);
  await page.getByRole('dialog').getByLabel('Кому передать').selectOption('anna');
  await expectNoPageOverflow(page);
  await expectVisualMatch(page, `check-transfer-dialog-${width}`, false, { maxDiffPixels: 3000 });
});

for (const width of [390, 1280]) for (const status of ['in_progress', 'completed'] as const) test(`filled-in sheet report (${status}) is responsive at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height }); await installReportMocks(page, freshReportState(status));
  await page.goto(status === 'completed' ? '/learn/checklists#completed' : '/learn/checklists');
  await page.getByText('Приёмка товара').click();
  await page.getByRole('button', { name: 'Предпросмотр', exact: true }).click();
  await page.getByRole('button', { name: 'Скачать PDF' }).waitFor();
  await expectNoPageOverflow(page);
  await expectVisualMatch(page, `check-report-${status}-${width}`, false, { maxDiffPixels: 3000 });
});

for (const width of [390, 1280]) test(`custom roles editor is responsive at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height }); await installCustomRolesMocks(page, freshRolesState({ enabled: true }));
  await page.goto(`/admin/custom-roles?role=${registrar.id}`);
  await page.getByLabel('Название роли').waitFor();
  await expectNoPageOverflow(page);
  await expectVisualMatch(page, `custom-roles-editor-${width}`, false, { maxDiffPixels: 3000 });
});

for (const width of [320, 390, 768, 1280]) test(`scale library cards and the archive tab are responsive at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height }); await installAdminAuthMock(page);
  const level = (value: number, label: string, score: number, color?: string) => ({ value, label, score, ...(color ? { color } : {}) });
  const scale = (id: string, name: string, over: Record<string, unknown> = {}) => ({
    id, organizationId: 'visual-org', name, status: 'active', isDefault: false, inUse: false, usageCount: 3,
    creator: { id: 'visual-admin', firstName: 'Visual', lastName: 'Admin' }, createdAt: '2026-10-01T10:00:00.000Z',
    levels: [level(0, 'Нет', 0), level(1, 'Частично', 5), level(2, 'Да', 10)], ...over,
  });
  await page.route('**/api/v1/checklist-scales', (route) => route.fulfill({ json: [
    scale('yes-no', 'Да / Нет', { isDefault: true, usageCount: 12, creator: null, levels: [level(0, 'Нет', 0, '#C62828'), level(1, 'Да', 1, '#2E7D32')] }),
    scale('quality', 'Качество обслуживания', { levels: [level(0, 'Плохо', 0), level(1, 'Нормально', 5, '#1565C0'), level(2, 'Отлично', 10)] }),
    scale('old', 'Старая шкала', { status: 'archived', usageCount: 0 }),
  ] }));
  await page.goto('/admin/checklists/scales');
  await expect(page.getByText('Качество обслуживания')).toBeVisible();
  await expectNoPageOverflow(page);
  await expectVisualMatch(page, `scale-cards-${width}`, false, { maxDiffPixels: 3000 });
  await page.getByRole('tab', { name: /Архив/ }).click();
  await expect(page.getByText('Старая шкала')).toBeVisible();
  await expectNoPageOverflow(page);
});

for (const width of [390, 1280]) test(`user import page is responsive at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height }); await installUsersImportMocks(page);
  await page.goto('/admin/users/import');
  await page.getByLabel('Выберите файл').setInputFiles({ name: 'people.csv', mimeType: 'text/csv', buffer: Buffer.from(importFileCsv) });
  await page.getByRole('button', { name: 'Проверить' }).click();
  await expect(page.getByText('Подразделение не найдено.')).toBeVisible();
  await expectNoPageOverflow(page);
  await expectVisualMatch(page, `users-import-${width}`, false, { maxDiffPixels: 3000 });
});

for (const width of [390, 1280]) test(`my devices and the sign-in journal are responsive at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  await installLoginJournalMocks(page, ['admin']);
  await page.goto(`/admin/users/${journalUserId}/logins`);
  await expect(page.getByText('Firefox · Linux').first()).toBeVisible();
  await expectNoPageOverflow(page);
  await expectVisualMatch(page, `user-logins-${width}`, false, { maxDiffPixels: 3000 });
  await installLoginJournalMocks(page);
  await page.goto('/profile?tab=sessions');
  await expect(page.getByRole('heading', { name: 'Мои устройства' })).toBeVisible();
  await expectNoPageOverflow(page);
  await expectVisualMatch(page, `my-devices-${width}`, false, { maxDiffPixels: 3000 });
});

for (const width of [390, 1280]) test(`own profile card is responsive at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  await installUserProfileMocks(page);
  await page.goto('/profile');
  const card = page.getByRole('region', { name: 'Личные данные' });
  await expect(card.getByLabel('Телефон')).toBeVisible();
  await card.getByLabel('Телефон').fill('+7 701 123 45 67');
  await card.getByLabel('О себе', { exact: true }).fill('Кладовщик склада №2, смена 2/2.');
  await card.scrollIntoViewIfNeeded();
  await expectNoPageOverflow(page);
  await expectVisualMatch(page, `own-profile-${width}`, false, { maxDiffPixels: 3000 });
});

for (const width of [390, 1280]) test(`activation without email is responsive at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height }); await installIdentityMocks(page);
  await page.goto('/activate');
  await page.getByLabel('ID или короткое имя организации').fill('demo');
  await page.getByLabel('Табельный номер').fill('10245');
  await page.getByLabel('Фамилия').fill('Каримова');
  await expect(page.getByRole('heading', { name: 'Активация учётной записи' })).toBeVisible();
  await expectNoPageOverflow(page);
  await expectVisualMatch(page, `activation-without-email-${width}`, false, { maxDiffPixels: 3000 });
});

for (const width of [390, 1280]) {
  test(`QR activation form is responsive at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await installIdentityMocks(page);
    await page.goto(`/activate#qr=personal.${sampleActivationQr.token}`);
    await expect(page.getByText('Учебная организация')).toBeVisible();
    await expectNoPageOverflow(page);
    await expectVisualMatch(page, `activation-qr-${width}`, false, { maxDiffPixels: 3000 });
  });

  test(`personal activation QR print sheet is responsive at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await installAdminMocks(page);
    const users = [
      { id: 'employee-1', firstName: 'Айгуль', lastName: 'Каримова', middleName: 'Ахметовна', employeeNumber: '10245', token: sampleActivationQr.token },
      { id: 'employee-2', firstName: 'Иван', lastName: 'Новиков', middleName: null, employeeNumber: '10319', token: 'b'.repeat(43) },
    ];
    await page.route('**/api/v1/users/invitations?*', (route) => route.fulfill({
      json: paginated(users.map(({ id, firstName, lastName, middleName }) => ({
        id, firstName, lastName, middleName, status: 'unsent', canIssueActivationQr: true, email: '', sentAt: null, expiresAt: null, sendCount: 0,
      }))),
    }));
    await page.route('**/api/v1/users/activation-qr/personal', (route) => route.fulfill({ json: { items: users, skipped: 0 } }));
    await page.goto('/admin/users');
    await page.getByRole('tab', { name: /^Приглашения/ }).click();
    await page.getByRole('checkbox', { name: 'Выбрать: Каримова Айгуль Ахметовна' }).check();
    await page.getByRole('checkbox', { name: 'Выбрать: Новиков Иван' }).check();
    await page.getByRole('button', { name: 'Личный QR для активации' }).click();
    await page.getByRole('button', { name: 'Выпустить QR' }).click();
    const dialog = page.getByRole('dialog', { name: 'Личный QR для активации' });
    await expect(dialog.getByRole('img')).toHaveCount(2);
    await expectNoPageOverflow(page);
    expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('.activation-qr-print .activation-qr-card')).toHaveCount(2);
    await expect(page.locator('.activation-qr-print')).toBeVisible();
    await page.emulateMedia({ media: 'screen' });
    await expectVisualMatch(page, `activation-qr-print-${width}`, false, { maxDiffPixels: 3000 });
  });
}

for (const width of [390, 1280]) test(`sign-in by employee number is responsive at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height }); await installIdentityMocks(page);
  await page.goto('/login');
  await page.getByRole('button', { name: 'Табельный номер', exact: true }).click();
  await expect(page.getByLabel('Табельный номер')).toBeVisible();
  await expectNoPageOverflow(page);
  await expectVisualMatch(page, `login-by-number-${width}`, false, { maxDiffPixels: 3000 });
});

for (const width of [390, 1280]) test(`user fields settings are responsive at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height }); await installUserFieldsMocks(page);
  await page.goto('/admin/user-fields');
  await expect(page.getByText('Табельный номер').first()).toBeVisible();
  await expectNoPageOverflow(page);
  await expectVisualMatch(page, `user-fields-${width}`, false, { maxDiffPixels: 3000 });
});

for (const width of [390, 1280]) test(`user field editor is responsive at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height }); await installUserFieldsMocks(page);
  await page.goto('/admin/user-fields');
  await page.getByRole('button', { name: 'Новое поле' }).click();
  await page.getByRole('dialog', { name: 'Новое поле' }).getByLabel('Название').fill('Размер обуви');
  await expectNoPageOverflow(page);
  await expectVisualMatch(page, `user-field-editor-${width}`, false, { maxDiffPixels: 3000 });
});

for (const width of [390, 1280]) test(`users bulk bar and report are responsive at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height }); await installUserBulkMocks(page);
  await page.goto('/admin/users');
  await page.getByRole('checkbox', { name: 'Выбрать всех на странице' }).check();
  await page.getByRole('button', { name: 'Выбрать всех, подходящих под фильтр: 45' }).waitFor();
  await page.getByRole('button', { name: 'Заблокировать' }).click();
  await page.getByRole('dialog', { name: 'Результат' }).getByText('Запрошено').waitFor();
  await page.evaluate(() => window.scrollTo(0, 0));
  await expectNoPageOverflow(page);
  await expectVisualMatch(page, `users-bulk-result-${width}`, false, { maxDiffPixels: 3000 });
});

for (const width of [390, 1280]) test(`user rights dialog is responsive at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height }); await installCustomRolesMocks(page, freshRolesState({ enabled: true }));
  await page.goto('/admin/users');
  if (width < 768) await page.getByRole('button', { name: /Подробнее: Петров/ }).click();
  await page.getByRole('button', { name: /Ещё действия: Петров/ }).first().click();
  await page.getByRole('menuitem', { name: 'Права', exact: true }).click();
  await page.getByRole('dialog').getByText('Итоговые права').waitFor();
  // Clicking a button below the fold scrolls the page, and a button inside the wide users table scrolls that table sideways;
  // whether either happened depends on timing, so the baseline is the page and every scroll container at their start.
  await page.evaluate(() => {
    window.scrollTo(0, 0);
    for (const element of document.querySelectorAll<HTMLElement>('*')) if (element.scrollLeft !== 0) element.scrollLeft = 0;
  });
  await expectNoPageOverflow(page);
  await expectVisualMatch(page, `user-rights-dialog-${width}`, false, { maxDiffPixels: 3000 });
});

for (const width of [390, 1280]) for (const [screen, path] of [
  ['list', '/admin/results/courses'], ['course', `/admin/results/courses/course/${courseA}`], ['user', `/admin/results/courses/user/${userA}`],
] as const) test(`course analytics ${screen} is responsive at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height }); await installCourseAnalyticsMocks(page, 'admin');
  await page.goto(path);
  await page.getByRole('table').first().waitFor();
  await expectNoPageOverflow(page);
  await expectVisualMatch(page, `course-analytics-${screen}-${width}`, false, { maxDiffPixels: 3000 });
});

for (const width of [375, 1440]) test(`checklist analytics tab is responsive at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height }); await installSheetAnalyticsMocks(page, 'admin');
  await page.goto('/admin/checklists/sheet-analytics');
  await page.getByTestId('sheet-analytics-scale').first().waitFor();
  await expectNoPageOverflow(page);
  await expectVisualMatch(page, `sheet-analytics-${width}`, false, { maxDiffPixels: 3000 });
});

// PR 520: the whole dashboard (all eight cards) and its "Customize" mode.
for (const width of [375, 1440]) test(`checklist analytics dashboard customize mode is responsive at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height }); await installSheetAnalyticsMocks(page, 'admin');
  await page.goto('/admin/checklists/sheet-analytics');
  await page.getByTestId('sheet-analytics-widget-heat').waitFor();
  await page.getByRole('button', { name: /Настроить дашборд/ }).click();
  await page.getByRole('group', { name: 'Какие карточки показывать' }).waitFor();
  await expectNoPageOverflow(page);
  await expectVisualMatch(page, `sheet-analytics-customize-${width}`, false, { fullPage: true, maxDiffPixels: 3000 });
});

// PR 520: the results behind a pie sector.
for (const width of [375, 1440]) test(`checklist analytics results behind a pie sector are responsive at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height }); await installSheetAnalyticsMocks(page, 'admin');
  await page.goto('/admin/checklists/sheet-analytics?slice=result%3Agood');
  await page.getByTestId('sheet-analytics-slice').getByRole('table').waitFor();
  await expectNoPageOverflow(page);
  await expectVisualMatch(page, `sheet-analytics-slice-${width}`, false, { maxDiffPixels: 3000 });
});

// PR 521: the check map card with an opened point (the tiles are flat, answered by the fixture).
for (const width of [375, 1440]) test(`checklist analytics check map is responsive at ${width}px`, async ({ page }) => {
  placesMode.value = 'data';
  await page.setViewportSize({ width, height }); await installSheetAnalyticsMocks(page, 'admin');
  await page.goto('/admin/checklists/sheet-analytics');
  await page.getByTestId('sheet-analytics-widget-heat').waitFor();
  await page.getByRole('button', { name: /Настроить дашборд/ }).click();
  await page.getByRole('checkbox', { name: 'Карта проверок' }).check();
  await page.getByRole('button', { name: /Готово/ }).click();
  const map = page.getByTestId('sheet-analytics-widget-map');
  await map.getByRole('button', { name: /Складская приёмка, Петров Пётр/ }).click();
  await map.getByRole('status').waitFor();
  await expectNoPageOverflow(page);
  await expectVisualMatch(page, `sheet-analytics-map-${width}`, false, { maxDiffPixels: 3000 });
});

for (const width of [375, 1440]) test(`one-sheet analytics by criteria is responsive at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height }); await installSheetAnalyticsMocks(page, 'admin');
  await page.goto(`/admin/checklists/sheet-analytics/${sheetA}`);
  await page.getByTestId('item-analytics').getByRole('table').waitFor();
  await expectNoPageOverflow(page);
  await expectVisualMatch(page, `sheet-item-analytics-${width}`, false, { maxDiffPixels: 3000 });
});

for (const width of [375, 1440]) test(`typed assessment compatibility state is responsive at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height }); await openTypedAssessment(page);
  await expectNoPageOverflow(page);
  await expectVisualMatch(page, `typed-assessment-compat-${width}`, false, { maxDiffPixels: 3000 });
});

for (const width of [375, 768, 1440]) test(`longread audio/video reader is responsive at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height }); await longreadPlaybackServer().reader(page, { direction: width === 768 ? 'rtl' : 'ltr' });
  await expectNoPageOverflow(page);
  await expectVisualMatch(page, `longread-playback-reader-${width}`, false, { maxDiffPixels: 3000 });
});
for (const role of ['admin', 'instructor'] as const) for (const width of [375, 1440]) test(`${role} longread audio/video editor is responsive at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height }); await longreadPlaybackServer().editor(page, { role });
  await expectNoPageOverflow(page);
  if (role === 'admin' && width === 1440) {
    // The desktop admin shell scrolls inside main; a page screenshot alone captures only the header.
    const blocks = page.locator('.lr-block');
    await blocks.nth(0).scrollIntoViewIfNeeded();
    await expectVisualMatch(page, `${role}-longread-playback-editor-${width}`, false, { fullPage: false, maxDiffPixels: 3000 });
    for (const [index, name] of [[1, 'video'], [2, 'embed']] as const) {
      await blocks.nth(index).locator('.lr-block-label').click();
      await blocks.nth(index).scrollIntoViewIfNeeded();
      await expectVisualMatch(page, `${role}-longread-playback-editor-${name}-${width}`, false, { fullPage: false, maxDiffPixels: 3000 });
    }
  } else await expectVisualMatch(page, `${role}-longread-playback-editor-${width}`, false, { maxDiffPixels: 3000 });
});

for (const width of [375, 1440]) for (const [screen, path] of [
  ['courses', '/admin/courses'], ['course', `/admin/courses/${longreadCourseId}`], ['lessons', '/admin/lessons'],
] as const) {
  test(`longread settings in ${screen} are responsive at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openLongreadEntrypoints(page, { enabled: true, path });
    await expect(page.getByRole('checkbox', { name: 'Лонгриды включены для организации' })).toBeChecked();
    await expectNoPageOverflow(page);
    await expectVisualMatch(page, `longread-settings-${screen}-${width}`, false, { maxDiffPixels: 3000 });
  });
}

for (const width of [375, 768, 1440]) {
  test(`longread media reader is responsive at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height }); await longreadFileServer().reader(page, width === 768 ? 'rtl' : 'ltr');
    await expectNoPageOverflow(page); if (width === 375) await expectTouchTargets(page);
    await expectVisualMatch(page, `longread-media-reader-${width}`, false, { maxDiffPixels: 3000 });
  });
}
for (const role of ['admin', 'instructor'] as const) for (const width of [375, 1440]) {
  test(`${role} longread media editor is responsive at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height }); await longreadFileServer().editor(page, { role });
    await expectNoPageOverflow(page); if (width === 375) await expectTouchTargets(page);
    await expectVisualMatch(page, `${role}-longread-media-editor-${width}`, false, { maxDiffPixels: 3000 });
  });
}


for (const width of [375, 768, 1440]) {
  for (const direction of ['ltr', 'rtl'] as const) {
    test(`longread reader ${direction} is responsive at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await longreadReaderServer({ direction }).attach(page);
      await expectNoPageOverflow(page);
      if (width <= 375) await expectTouchTargets(page);
      await expectVisualMatch(page, `longread-reader-${direction}-${width}`, false, { maxDiffPixels: 3000 });
    });
  }
  test(`longread preview is responsive at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const { dialog, forbiddenWrites } = await openLongreadPreview(page, { chapter: 1 });
    await expectNoPageOverflow(page);
    await expectVisualMatch(page, `longread-preview-${width}`, false, { fullPage: false, maxDiffPixels: 3000 });
    expect(forbiddenWrites).toEqual([]); await expect(dialog).toBeVisible();
  });
}

for (const role of ['admin', 'instructor'] as const) {
  for (const width of [375, 1440]) {
    test(`${role} longread editor is responsive at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await longreadEditorServer().attach(page, { role });
      await expectNoPageOverflow(page);
      if (width <= 375) await expectTouchTargets(page);
      await expectVisualMatch(page, `${role}-longread-editor-${width}`, false, { maxDiffPixels: 3000 });
    });
  }
}

for (const width of [375, 1440]) {
  test(`admin longread composite blocks are responsive at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await longreadEditorServer(longreadCompositeFixture()).attach(page);
    await expectNoPageOverflow(page);
    await expectVisualMatch(page, `admin-longread-composite-${width}`, false, { maxDiffPixels: 3000 });
  });
}

async function expectNoPageOverflow(page: Page) {
  const dimensions = await page.evaluate(() => ({
    clientWidth: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
    // The frame of the app hides what sticks out instead of widening the document, so the top bar is measured on its own: if it does not fit, a click can shift the whole page sideways.
    topBarOverflow: Array.from(document.querySelectorAll('.admin-topheader')).reduce((most, bar) => Math.max(most, bar.scrollWidth - bar.clientWidth), 0),
  }));
  expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.clientWidth);
  expect(dimensions.topBarOverflow).toBeLessThanOrEqual(0);
}

async function expectTouchTargets(page: Page) {
  // A size that is still changing (a button on its way to its height) is not measured: the end of every running transition (not of endless animations) is awaited.
  await page.evaluate(() => Promise.all(document.getAnimations().filter((animation) => animation instanceof CSSTransition).map((animation) => animation.finished.catch(() => undefined))));
  const undersized = await page.locator('button:visible, a[role="button"]:visible').evaluateAll((elements) =>
    elements
      .map((element) => {
        const rect = element.getBoundingClientRect();
        return {
          label: element.getAttribute('aria-label') ?? element.textContent?.trim(),
          height: rect.height,
          width: rect.width,
          // The phone top bar has the sizes of the reference («эталон»: 34x36 frames, a 24 px icon button); 24 px is the AA minimum of WCAG 2.2 (2.5.8).
          least: element.closest('.admin-topheader') ? 24 : 44,
        };
      })
      .filter(({ height, width, least }) => height < least || width < least),
  );
  expect(undersized, JSON.stringify(undersized)).toEqual([]);
}

// Real pixel-baseline regression assertion (not just an artifact upload): fails the test
// when rendered pixels drift from the committed baseline in <spec-name>-snapshots/. See
// visual-tests/README.md for the controlled baseline-update procedure.
//
// `networkidle` plus a short settle guards against capturing a screenshot before in-flight
// rendering work (e.g. a route that resolves a tick late) has finished.
async function expectVisualMatch(page: Page, name: string, soft = false, options: { fullPage?: boolean; maxDiffPixels?: number; mask?: Locator[] } = {}) {
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(300);
  // The clicks of a test scroll the page by a few pixels, in most runs and not in some, and whatever is fixed to the screen (the bottom bar of a phone, a window) is drawn where the screen is at that moment. A whole-page picture is taken from the top, every time.
  if (options.fullPage !== false) await page.evaluate(() => window.scrollTo(0, 0));
  const assertion = soft ? expect.soft(page) : expect(page);
  await assertion.toHaveScreenshot(`${name}.png`, { fullPage: true, ...options });
}

async function installAdminMocks(page: Page) {
  await page.route('**/api/v1/user-fields/for-users', (route) => route.fulfill({ json: { items: [] } }));
  await page.route('**/api/v1/departments?*', (route) => route.fulfill({ json: paginated([{ id: 'visual-department', name: 'Обучение' }]) }));
  // The authenticated shell reconciles the cached theme in the background.
  // Keep that request inside the visual fixture so a real API (or a refused
  // proxy connection) cannot change when the dialog screenshot is captured.
  await page.route('**/api/v1/organizations/visual-org/theme', (route) => route.fulfill({
    json: {
      themeSettings: {
        colorPrimary: '#4f46e5',
        colorPrimaryHover: '#4338ca',
      },
    },
  }));
  await page.route('**/api/v1/auth/me', (route) => route.fulfill({
    json: {
      id: 'visual-admin',
      organizationId: 'visual-org',
      email: 'admin@example.invalid',
      firstName: 'Visual',
      lastName: 'Admin',
      middleName: null,
      position: null,
      shift: null,
      phone: null,
      status: 'active',
      // Keep the authenticated locale aligned with the Russian visual baselines and
      // the Russian labels used by the interaction assertions below.
      locale: 'ru',
      timezone: 'UTC',
      roles: ['admin'],
    },
  }));
  await page.route('**/api/v1/users?*', (route) => route.fulfill({
    json: {
      items: [{
        id: 'visual-user', organizationId: 'visual-org', email: 'learner@example.invalid',
        firstName: 'Responsive', lastName: 'Learner', middleName: null, position: 'Designer',
        shift: null, phone: null, status: 'active', locale: 'en', timezone: 'UTC',
        lastLoginAt: '2026-01-15T12:00:00.000Z', createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-15T12:00:00.000Z', memberships: [{ role: 'learner' }],
      }],
      page: 1,
      pageSize: 20,
      total: 1,
    },
  }));
}

function paginated<T>(items: T[]) {
  return { items, page: 1, pageSize: 100, total: items.length };
}

// Mirrors apps/web/src/shared/api/types.ts -- every required field is included so a
// Playwright network mock can't silently drift from what the frontend actually expects,
// even though page.route() responses aren't type-checked against those types.
function course(overrides: { id: string; title: string; status: string; slug?: string; category?: string | null; durationMinutes?: number | null }) {
  return {
    id: overrides.id,
    organizationId: 'visual-org',
    title: overrides.title,
    slug: overrides.slug ?? overrides.id,
    description: null,
    category: overrides.category ?? null,
    durationMinutes: overrides.durationMinutes ?? null,
    status: overrides.status,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

async function installLearnerMocks(page: Page) {
  await page.route('**/api/v1/auth/me', (route) => route.fulfill({
    json: {
      id: 'visual-learner',
      organizationId: 'visual-org',
      email: 'learner@example.invalid',
      firstName: 'Visual',
      lastName: 'Learner',
      middleName: null,
      position: null,
      shift: null,
      phone: null,
      status: 'active',
      locale: 'ru',
      timezone: 'UTC',
      roles: ['learner'],
    },
  }));
  await page.route('**/api/v1/learner-dashboard', (route) => route.fulfill({
    json: {
      coursesCount: 3,
      pendingAssignmentsCount: 2,
      availableAssessmentsCount: 1,
      certificatesCount: 0,
      continueLearning: [],
      upcomingDeadlines: [
        { id: 'assignment-1', courseTitle: 'Onboarding basics', dueAt: '2099-01-01T00:00:00.000Z' },
        { id: 'assignment-2', courseTitle: 'Fire safety refresher', dueAt: '2099-02-01T00:00:00.000Z' },
      ],
      recentActivity: [],
    },
  }));
  // Stage 27.22: the portal shows the courses with their progress, so these answers are fixed too.
  const stamp = '2026-01-15T12:00:00.000Z';
  const courses = ['Onboarding basics', 'Fire safety refresher', 'Customer service'].map((title, index) => ({
    id: `visual-course-${index + 1}`, organizationId: 'visual-org', title, slug: `visual-course-${index + 1}`, description: null, category: null, durationMinutes: null,
    status: 'published', createdAt: stamp, updatedAt: stamp,
  }));
  await page.route(/\/api\/v1\/(my-)?courses\?/, (route) => route.fulfill({ json: { items: courses, total: courses.length, page: 1, pageSize: 100 } }));
  await page.route(/\/api\/v1\/courses\/visual-course-(\d)\/completion$/, (route) => {
    const index = Number(/visual-course-(\d)/.exec(route.request().url())![1]);
    const completed = [2, 5, 4][index - 1]!;
    return route.fulfill({ json: { courseId: `visual-course-${index}`, userId: 'visual-learner', organizationId: 'visual-org', totalLessons: 5, completedLessons: completed, isCompleted: completed === 5, percentage: completed * 20 } });
  });
  await page.route('**/api/v1/assignments?**', (route) => route.fulfill({ json: { items: [], total: 0, page: 1, pageSize: 100 } }));
  await page.route('**/api/v1/checklists/free', (route) => route.fulfill({ json: [] }));
}

async function installLearnerChecklistsMocks(page: Page) {
  await page.route('**/api/v1/auth/me', (route) => route.fulfill({
    json: {
      id: 'visual-learner', organizationId: 'visual-org', email: 'learner@example.invalid',
      firstName: 'Visual', lastName: 'Learner', middleName: null, position: null, shift: null,
      phone: null, status: 'active', locale: 'ru', timezone: 'UTC', roles: ['learner'],
    },
  }));
  await page.route('**/api/v1/checklist-instances/mine', (route) => route.fulfill({ json: [] }));
  // PR 353: no free-access checklists unless a test installs a catalog.
  await page.route('**/api/v1/checklists/free', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/v1/checklist-sessions?**', (route) => route.fulfill({
    json: paginated([{
      id: 'session-1', organizationId: 'visual-org', instanceId: 'instance-1', observerId: 'observer-1',
      status: 'scheduled', version: 2, scheduledAt: '2026-02-01T09:00:00.000Z', startedAt: null,
      pausedAt: null, locationCapturePolicy: 'off', timezone: 'UTC', overdue: false,
      strengths: null, developmentAreas: null, nextSteps: null,
      createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
      checklist: { id: 'checklist-1', title: 'Opening shift checklist' },
      learner: { id: 'visual-learner', firstName: 'Visual', lastName: 'Learner', email: 'learner@example.invalid' },
      observer: { id: 'observer-1', firstName: 'Olga', lastName: 'Observer', email: 'observer@example.invalid' },
      result: { instanceStatus: 'assigned', percentage: null, passed: null, scored: null, visible: false },
    }]),
  }));
}

async function installManagerMocks(page: Page) {
  await page.route('**/api/v1/auth/me', (route) => route.fulfill({
    json: {
      id: 'visual-manager',
      organizationId: 'visual-org',
      email: 'manager@example.invalid',
      firstName: 'Visual',
      lastName: 'Manager',
      middleName: null,
      position: null,
      shift: null,
      phone: null,
      status: 'active',
      locale: 'ru',
      timezone: 'UTC',
      roles: ['manager'],
    },
  }));
  await page.route('**/api/v1/manager/team-summary', (route) => route.fulfill({
    json: {
      membersCount: 2,
      completionRate: 62,
      dueThisWeekCount: 1,
      overdueCount: 1,
      avgTeamScore: 78,
      upcomingDeadlines: [{ courseTitle: 'Safety at work', userId: 'visual-user-1', dueAt: '2099-01-01T00:00:00.000Z' }],
      overdueAssignments: [{ assignmentId: 'assignment-1', courseTitle: 'Onboarding basics', userId: 'visual-user-1', groupId: null, groupName: null, dueAt: '2025-01-01T00:00:00.000Z' }],
      members: [
        { userId: 'visual-user-1', firstName: 'Responsive', lastName: 'One', email: 'one@example.invalid', activeCoursesCount: 2, completionPercent: 40, status: 'risk' },
        { userId: 'visual-user-2', firstName: 'Responsive', lastName: 'Two', email: 'two@example.invalid', activeCoursesCount: 1, completionPercent: 90, status: 'good' },
        { userId: 'visual-user-3', firstName: 'Responsive', lastName: 'Three', email: 'three@example.invalid', activeCoursesCount: 3, completionPercent: 65, status: 'good' },
      ],
    },
  }));
  await page.route(/\/api\/v1\/(my-)?courses\?/, (route) => route.fulfill({
    json: paginated([
      course({ id: 'course-1', title: 'Onboarding basics', status: 'published' }),
      course({ id: 'course-2', title: 'Safety at work', status: 'published' }),
    ]),
  }));
}

async function installManagerChecklistsAnalyticsMocks(page: Page) {
  await installManagerMocks(page);
  await page.route('**/api/v1/checklists', (route) => route.fulfill({
    json: [{
      id: 'checklist-1', organizationId: 'visual-org', title: 'Opening shift checklist', description: null,
      status: 'published', scoringMode: 'sum_points', passThreshold: 80, scaleLevels: null, requiresReview: true,
      createdBy: 'visual-manager', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', items: [],
    }],
  }));
  await page.route('**/api/v1/checklists/manager-analytics*', (route) => route.fulfill({
    json: {
      summary: { totalEmployees: 3, totalSessions: 6, completedSessions: 5, averagePercentage: 78, lowCount: 1, highCount: 2, noCompletionCount: 1 },
      thresholds: { high: 90, low: 60 },
      distribution: [{ bucket: 'low', count: 1 }, { bucket: 'mid', count: 2 }, { bucket: 'high', count: 2 }],
      trend: [
        { date: '2026-02-05', averagePercentage: 65, count: 2 },
        { date: '2026-02-12', averagePercentage: 80, count: 2 },
        { date: '2026-02-19', averagePercentage: 88, count: 1 },
      ],
      employees: [
        { userId: 'visual-user-1', firstName: 'Responsive', lastName: 'One', email: 'one@example.invalid', department: 'Warehouse', departmentId: 'visual-dept-1', sessionsCount: 3, completedCount: 3, averagePercentage: 88, trend: 'up', lastSessionAt: '2026-02-19T00:00:00.000Z' },
        { userId: 'visual-user-2', firstName: 'Responsive', lastName: 'Two', email: 'two@example.invalid', department: 'Warehouse', departmentId: 'visual-dept-1', sessionsCount: 2, completedCount: 2, averagePercentage: 55, trend: 'down', lastSessionAt: '2026-02-12T00:00:00.000Z' },
        { userId: 'visual-user-3', firstName: 'Responsive', lastName: 'Three', email: 'three@example.invalid', department: null, departmentId: null, sessionsCount: 0, completedCount: 0, averagePercentage: null, trend: null, lastSessionAt: null },
      ],
      departments: [{ departmentId: 'visual-dept-1', name: 'Warehouse', employeesCount: 2, sessionsCount: 5, completedCount: 5, averagePercentage: 74, noCompletionCount: 0 }],
      departmentOptions: [{ id: 'visual-dept-1', name: 'Warehouse' }],
      managers: [
        { managerId: 'visual-manager-a', name: 'Primary direct manager', employeesCount: 2, completedCount: 5, averagePercentage: 74 },
        { managerId: 'visual-manager-b', name: 'Primary functional manager', employeesCount: 2, completedCount: 5, averagePercentage: 74 },
        { managerId: null, name: null, employeesCount: 1, completedCount: 0, averagePercentage: null },
      ],
      managerOptions: [{ id: 'visual-manager-a', name: 'Primary direct manager' }, { id: 'visual-manager-b', name: 'Primary functional manager' }],
    },
  }));
}

async function installInstructorMocks(page: Page) {
  await page.route('**/api/v1/auth/me', (route) => route.fulfill({
    json: {
      id: 'visual-instructor',
      organizationId: 'visual-org',
      email: 'instructor@example.invalid',
      firstName: 'Visual',
      lastName: 'Instructor',
      middleName: null,
      position: null,
      shift: null,
      phone: null,
      status: 'active',
      locale: 'ru',
      timezone: 'UTC',
      roles: ['instructor'],
    },
  }));
  await page.route(/\/api\/v1\/(my-)?courses\?/, (route) => route.fulfill({
    json: paginated([
      course({ id: 'course-1', title: 'Onboarding basics', status: 'published' }),
      course({ id: 'course-2', title: 'Draft course', status: 'draft' }),
      course({ id: 'course-3', title: 'Safety at work', status: 'published' }),
    ]),
  }));
  await page.route('**/api/v1/progress?*', (route) => route.fulfill({ json: paginated([]) }));
}

function lesson(overrides: { id: string; courseId: string; title: string; order: number; status: string }) {
  return {
    id: overrides.id,
    organizationId: 'visual-org',
    courseId: overrides.courseId,
    title: overrides.title,
    slug: overrides.id,
    description: null,
    type: 'text',
    order: overrides.order,
    status: overrides.status,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

function checklistItem(overrides: { id: string; checklistId: string; order: number; text: string; groupId?: string | null; isRequired?: boolean }) {
  return {
    points: 10,
    isRequired: true,
    photoRequired: false,
    ...overrides,
  };
}

async function installAdminAuthMock(page: Page) {
  await page.route('**/api/v1/auth/me', (route) => route.fulfill({
    json: {
      id: 'visual-admin',
      organizationId: 'visual-org',
      email: 'admin@example.invalid',
      firstName: 'Visual',
      lastName: 'Admin',
      middleName: null,
      position: null,
      shift: null,
      phone: null,
      status: 'active',
      locale: 'ru',
      timezone: 'UTC',
      roles: ['admin'],
    },
  }));
}

async function installCourseBuilderMocks(page: Page) {
  await installAdminAuthMock(page);
  await page.route('**/api/v1/organizations/visual-org/features', (route) => route.fulfill({ json: { longreadEnabled: false } }));
  await page.route('**/api/v1/courses/course-1', (route) => route.fulfill({
    json: course({ id: 'course-1', title: 'Onboarding basics', status: 'published' }),
  }));
  await page.route('**/api/v1/courses/course-1/lessons', (route) => route.fulfill({
    json: [
      lesson({ id: 'lesson-1', courseId: 'course-1', title: 'Welcome to the team', order: 1, status: 'published' }),
      lesson({ id: 'lesson-2', courseId: 'course-1', title: 'Workplace safety basics', order: 2, status: 'published' }),
      lesson({ id: 'lesson-3', courseId: 'course-1', title: 'Emergency procedures', order: 3, status: 'draft' }),
    ],
  }));
}

async function installChecklistBuilderMocks(page: Page) {
  await installAdminAuthMock(page);
  await page.route('**/api/v1/checklists', (route) => route.fulfill({
    json: [{
      id: 'checklist-1',
      organizationId: 'visual-org',
      title: 'Opening shift checklist',
      description: 'Complete before serving the first customer.',
      status: 'draft',
      scoringMode: 'sum_points',
      passThreshold: 80,
      scaleLevels: null,
      requiresReview: true,
      createdBy: 'visual-admin',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      items: [
        checklistItem({ id: 'item-1', checklistId: 'checklist-1', order: 1, text: 'Turn on the lights and equipment' }),
        checklistItem({ id: 'item-2', checklistId: 'checklist-1', order: 2, text: 'Check the temperature log' }),
        checklistItem({ id: 'item-3', checklistId: 'checklist-1', order: 3, text: 'Restock the front counter' }),
      ],
    }],
  }));
  // PR 296 observation-sheet builder: fetched on mount, empty is a valid/expected state here.
  await page.route('**/api/v1/checklists/checklist-1/groups', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/v1/checklist-scales', (route) => route.fulfill({ json: [] }));
}

async function installChecklistSessionsMocks(page: Page) {
  await installAdminAuthMock(page);
  await page.route('**/api/v1/checklist-sessions/participants**', (route) => {
    const url = new URL(route.request().url());
    const role = url.searchParams.get('role');
    const items = role === 'observer'
      ? [{ id: 'observer-1', firstName: 'Olga', lastName: 'Observer', email: 'observer@example.invalid', position: 'Shift lead' }]
      : [{ id: 'learner-1', firstName: 'Leo', lastName: 'Learner', email: 'learner@example.invalid', position: 'Barista' }];
    return route.fulfill({ json: { items, page: 1, pageSize: 20, total: items.length } });
  });
  await page.route('**/api/v1/checklists?status=published', (route) => route.fulfill({
    json: [{
      id: 'checklist-1',
      organizationId: 'visual-org',
      title: 'Opening shift checklist',
      description: 'Complete before serving the first customer.',
      status: 'published',
      scoringMode: 'sum_points',
      passThreshold: 80,
      scaleLevels: null,
      requiresReview: true,
      createdBy: 'visual-admin',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      items: [checklistItem({ id: 'item-1', checklistId: 'checklist-1', order: 1, text: 'Turn on the lights and equipment' })],
    }],
  }));
  await page.route('**/api/v1/checklist-sessions{,/to-conduct}?**', (route) => route.fulfill({
    json: {
      items: [{
        id: 'session-1',
        organizationId: 'visual-org',
        instanceId: 'instance-1',
        observerId: 'observer-1',
        status: 'scheduled',
        version: 1,
        scheduledAt: '2026-02-01T09:00:00.000Z',
        startedAt: null,
        pausedAt: null,
        locationCapturePolicy: 'off',
        timezone: 'UTC',
        overdue: false,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        checklist: { id: 'checklist-1', title: 'Opening shift checklist' },
        learner: { id: 'learner-1', firstName: 'Leo', lastName: 'Learner', email: 'learner@example.invalid' },
        observer: { id: 'observer-1', firstName: 'Olga', lastName: 'Observer', email: 'observer@example.invalid' },
        result: { instanceStatus: 'assigned', percentage: 0, passed: false, scored: false, visible: true },
      }],
      page: 1,
      pageSize: 20,
      total: 1,
    },
  }));
}

async function installChecklistSessionReportMocks(page: Page) {
  await installAdminAuthMock(page);
  const session = {
    id: 'session-1', organizationId: 'visual-org', instanceId: 'instance-1', observerId: 'observer-1',
    status: 'completed', version: 3, scheduledAt: '2026-02-01T09:00:00.000Z', startedAt: '2026-02-01T09:05:00.000Z',
    pausedAt: null, locationCapturePolicy: 'required', timezone: 'UTC', overdue: false,
    strengths: 'Great attention to detail', developmentAreas: null, nextSteps: null,
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-02-01T09:05:00.000Z',
    checklist: { id: 'checklist-1', title: 'Opening shift checklist' },
    learner: { id: 'learner-1', firstName: 'Leo', lastName: 'Learner', email: 'learner@example.invalid' },
    observer: { id: 'observer-1', firstName: 'Olga', lastName: 'Observer', email: 'observer@example.invalid' },
    result: { instanceStatus: 'completed', percentage: 92, passed: true, scored: true, visible: true },
  };
  await page.route('**/api/v1/checklist-sessions/session-1{,/conduct}', (route) => route.fulfill({ json: session }));
  await page.route('**/api/v1/checklist-sessions/session-1/report', (route) => route.fulfill({ json: sessionReportFixture(session) }));
  await page.route('**/api/v1/checklist-sessions/session-1/events', (route) => route.fulfill({
    json: [
      { id: 'event-1', organizationId: 'visual-org', sessionId: 'session-1', eventType: 'created', actorUserId: 'observer-1', metadata: null, createdAt: '2026-01-01T00:00:00.000Z' },
      { id: 'event-2', organizationId: 'visual-org', sessionId: 'session-1', eventType: 'completed', actorUserId: 'observer-1', metadata: null, createdAt: '2026-02-01T09:30:00.000Z' },
    ],
  }));
  await page.route('**/api/v1/checklist-sessions/session-1/score-revisions', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/v1/checklist-sessions/session-1/location', (route) => route.fulfill({
    json: [{ id: 'capture-1', organizationId: 'visual-org', sessionId: 'session-1', capturePoint: 'start', status: 'captured', capturedBy: 'observer-1', capturedAt: '2026-02-01T09:05:00.000Z' }],
  }));
  await page.route('**/api/v1/checklist-instances/instance-1', (route) => route.fulfill({
    json: {
      id: 'instance-1', organizationId: 'visual-org', checklistId: 'checklist-1', userId: 'learner-1',
      assignedBy: 'observer-1', reviewerId: null, reviewAssignedAt: null, reviewAssignedBy: null,
      status: 'completed', totalScore: 10, maxScore: 10, percentage: 92, passed: true,
      dueAt: null, submittedAt: '2026-02-01T09:25:00.000Z', completedAt: '2026-02-01T09:30:00.000Z',
      createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-02-01T09:30:00.000Z',
      checklist: {
        id: 'checklist-1', organizationId: 'visual-org', title: 'Opening shift checklist', description: null,
        status: 'published', scoringMode: 'sum_points', passThreshold: 80, scaleLevels: null, requiresReview: false,
        createdBy: 'visual-admin', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
        items: [checklistItem({ id: 'item-1', checklistId: 'checklist-1', order: 1, text: 'Turn on the lights and equipment' })],
      },
      results: [{ id: 'result-1', itemId: 'item-1', checked: true, scaleLevel: null, points: 10, photoUrl: null, photoFileName: null, comment: 'Done well', reviewStatus: 'approved', reviewComment: null, reviewedBy: null, reviewedAt: null }],
    },
  }));
}

async function installInstructorConductMocks(page: Page, overviewFixture = false, observerRole: 'instructor' | 'learner' | 'manager' = 'instructor') {
  await page.route('**/api/v1/auth/me', (route) => route.fulfill({
    json: {
      id: 'visual-instructor',
      organizationId: 'visual-org',
      email: 'instructor@example.invalid',
      firstName: 'Visual',
      lastName: 'Instructor',
      middleName: null,
      position: null,
      shift: null,
      phone: null,
      status: 'active',
      locale: 'ru',
      timezone: 'UTC',
      roles: [observerRole],
    },
  }));
  await page.route('**/api/v1/checklist-instances/review-queue**', (route) => route.fulfill({ json: paginated([]) }));
  await page.route('**/api/v1/checklists/analytics**', (route) => route.fulfill({
    json: {
      assignmentsTotal: 0, counts: { assigned: 0, in_progress: 0, submitted: 0, completed: 0, expired: 0 },
      completionRate: 0, passRate: 0, averagePercentage: 0, expiredRate: 0, pendingReview: 0,
      averageCompletionTimeMs: 0, averageReviewTimeMs: 0,
    },
  }));
  const instructorSession = {
    id: 'session-1',
    organizationId: 'visual-org',
    instanceId: 'instance-1',
    observerId: 'visual-instructor',
    status: 'in_progress',
    version: 2,
    scheduledAt: '2026-02-01T09:00:00.000Z',
    startedAt: '2026-02-01T09:05:00.000Z',
    pausedAt: null,
    locationCapturePolicy: 'off',
    timezone: 'UTC',
    overdue: false,
    strengths: null,
    developmentAreas: null,
    nextSteps: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-02-01T09:05:00.000Z',
    checklist: { id: 'checklist-1', title: 'Opening shift checklist' },
    learner: { id: 'learner-1', firstName: 'Leo', lastName: 'Learner', email: 'learner@example.invalid' },
    observer: { id: 'visual-instructor', firstName: 'Visual', lastName: 'Instructor', email: 'instructor@example.invalid' },
    result: { instanceStatus: 'in_progress', percentage: 0, passed: false, scored: false, visible: true },
  };
  await page.route('**/api/v1/checklist-sessions{,/to-conduct}?**', (route) => route.fulfill({ json: paginated([instructorSession]) }));
  // Distinct from the list route above (no query string) -- fetched by ChecklistSessionConduct
  // when the observer opens a session from the "Conduct" tab.
  await page.route('**/api/v1/checklist-sessions/session-1{,/conduct}', (route) => route.fulfill({ json: instructorSession }));
  await page.route('**/api/v1/checklist-instances/instance-1', (route) => route.fulfill({
    json: {
      id: 'instance-1',
      organizationId: 'visual-org',
      checklistId: 'checklist-1',
      userId: 'learner-1',
      assignedBy: 'visual-instructor',
      reviewerId: null,
      reviewAssignedAt: null,
      reviewAssignedBy: null,
      status: 'in_progress',
      totalScore: 0,
      maxScore: 10,
      percentage: 0,
      passed: false,
      dueAt: null,
      submittedAt: null,
      completedAt: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-02-01T09:05:00.000Z',
      checklist: {
        id: 'checklist-1',
        organizationId: 'visual-org',
        title: 'Opening shift checklist',
        description: 'Complete before serving the first customer.',
        status: 'published',
        scoringMode: 'sum_points',
        passThreshold: 80,
        scaleLevels: null,
        requiresReview: true,
        createdBy: 'visual-admin',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        itemGroups: overviewFixture ? [{ id: 'group-1', checklistId: 'checklist-1', title: 'Opening the workplace', order: 0 }] : [],
        items: [
          checklistItem({ id: 'item-1', checklistId: 'checklist-1', order: 1, text: 'Turn on the lights and equipment', groupId: overviewFixture ? 'group-1' : null }),
          ...(overviewFixture ? [
            checklistItem({ id: 'item-2', checklistId: 'checklist-1', order: 2, text: 'Greet the first customer', groupId: 'group-1', isRequired: false }),
            checklistItem({ id: 'item-3', checklistId: 'checklist-1', order: 3, text: 'Inspect the spare equipment', isRequired: false }),
          ] : []),
        ],
      },
      results: overviewFixture ? [
        { id: 'result-2', itemId: 'item-2', checked: false, scaleLevel: null, points: 0, photoUrl: null, photoFileName: null, comment: null, reviewStatus: 'pending', reviewComment: null, reviewedBy: null, reviewedAt: null, answerState: 'answered' },
        { id: 'result-3', itemId: 'item-3', checked: false, scaleLevel: null, points: 0, photoUrl: null, photoFileName: null, comment: null, reviewStatus: 'pending', reviewComment: null, reviewedBy: null, reviewedAt: null, answerState: 'skipped' },
      ] : [],
    },
  }));
}

async function installGuestMock(page: Page) {
  let refreshRequests = 0;
  const unauthorized = (path: string) => ({
    status: 401,
    json: {
      statusCode: 401,
      error: { code: 'UNAUTHORIZED', message: 'Synthetic guest session' },
      path,
      timestamp: '2026-01-15T12:00:00.000Z',
    },
  });

  await page.route('**/api/v1/auth/refresh', (route) => {
    refreshRequests += 1;
    return route.fulfill(unauthorized('/api/v1/auth/refresh'));
  });
  await page.route('**/api/v1/auth/me', (route) => route.fulfill(unauthorized('/api/v1/auth/me')));

  return () => refreshRequests;
}

for (const width of widths) {
  test.describe(`${width}px viewport`, () => {
    test.use({ viewport: { width, height } });
    test.beforeEach(async ({ page }) => {
      await page.route('**/api/v1/checklist-sessions/to-conduct?**', (route) => route.fulfill({ json: paginated([]) }));
    });

    test('matches the public navigation baseline without page overflow', async ({ page }) => {
      const getRefreshRequests = await installGuestMock(page);
      await page.goto('/');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect.poll(getRefreshRequests).toBeGreaterThan(0);
      await expectNoPageOverflow(page);
      if (width <= 375) await expectTouchTargets(page);
      await expectVisualMatch(page, `public-home-${width}`);
    });

    test('keeps admin navigation, table, form, and dialog responsive', async ({ page }) => {
      await installAdminMocks(page);
      await page.goto('/admin/users');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await page.getByRole('button', { name: 'Добавить пользователя' }).click();
      const dialog = page.getByRole('dialog', { name: 'Добавить пользователя' });
      await expect(dialog).toBeVisible();
      await expect(dialog.getByRole('heading', { level: 2 })).toBeVisible();
      await expect(dialog.getByLabel('Подразделение', { exact: true })).toBeEnabled();
      await page.evaluate(() => document.fonts.ready);
      await expectNoPageOverflow(page);
      if (width <= 375) await expectTouchTargets(page);

      const dialogFits = await page.evaluate(() => {
        const dialog = document.querySelector('dialog.ds-window[open]');
        if (!dialog) return false;
        const rect = dialog.getBoundingClientRect();
        return rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight;
      });
      expect(dialogFits).toBe(true);
      await expectVisualMatch(page, `admin-users-${width}`);
    });

    test('keeps the learner dashboard responsive', async ({ page }) => {
      await installLearnerMocks(page);
      await page.goto('/learn');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expectNoPageOverflow(page);
      if (width <= 375) await expectTouchTargets(page);
      await expectVisualMatch(page, `learner-home-${width}`);
    });

    test('keeps the learner training sessions section responsive', async ({ page }) => {
      await installLearnerChecklistsMocks(page);
      await page.goto('/learn/checklists');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.getByText('Opening shift checklist')).toBeVisible();
      await expectNoPageOverflow(page);
      if (width <= 375) await expectTouchTargets(page);
      await expectVisualMatch(page, `learner-checklist-sessions-${width}`);
    });

    test('keeps the learner free checklists catalog responsive', async ({ page }) => {
      await installLearnerChecklistsMocks(page);
      await page.route('**/api/v1/checklists/free', (route) => route.fulfill({
        json: [
          { id: 'free-1', title: 'Opening shift checklist', description: 'Complete before serving the first customer.', itemCount: 12, pinned: false, activeInstanceId: null, activeInstanceStatus: null },
          { id: 'free-2', title: 'Closing shift checklist with a deliberately long title that has to wrap on a phone', description: null, itemCount: 7, pinned: false, activeInstanceId: 'instance-2', activeInstanceStatus: 'in_progress' },
        ],
      }));
      await page.goto('/learn/checklists');
      await expect(page.getByRole('heading', { name: /All my checklists|Все мои листы/ })).toBeVisible();
      await expect(page.getByRole('button', { name: /^(Start|Начать)$/ })).toBeVisible();
      await expect(page.getByRole('button', { name: /^(Continue|Продолжить)$/ })).toBeVisible();
      await expectNoPageOverflow(page);
      if (width <= 375) await expectTouchTargets(page);
      await expectVisualMatch(page, `learner-free-checklists-${width}`);
    });

    test('keeps the learner pinned checklist tiles responsive', async ({ page }) => {
      await installLearnerChecklistsMocks(page);
      await page.route('**/api/v1/checklists/free', (route) => route.fulfill({
        json: [
          { id: 'free-1', title: 'Opening shift checklist', description: null, itemCount: 12, pinned: true, coverUpdatedAt: '2026-10-27T10:00:00.000Z', activeInstanceId: null, activeInstanceStatus: null },
          { id: 'free-2', title: 'Closing shift checklist with a deliberately long title that has to wrap on a phone', description: null, itemCount: 7, pinned: true, activeInstanceId: 'instance-2', activeInstanceStatus: 'in_progress' },
          { id: 'free-3', title: 'Cash desk audit', description: 'Not pinned, stays in the big block.', itemCount: 5, pinned: false, activeInstanceId: null, activeInstanceStatus: null },
        ],
      }));
      // PR 355: one tile has a picture (a deterministic inline SVG), the other falls back to the default illustration.
      // PR 400: the picture comes from the API file route and is shown through a blob: URL.
      const cover = '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#bfdbfe"/><circle cx="160" cy="90" r="40" fill="#2563eb"/></svg>';
      await page.route('**/api/v1/checklists/free-1/cover/file', (route) => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: cover }));
      await page.goto('/learn/checklists');
      await expect(page.getByRole('heading', { name: /Pinned checklists|Закреплённые листы/ })).toBeVisible();
      // The picture is shown on the tile and again on the row of the same checklist in the big block.
      await expect(page.locator('img[alt*="Opening shift checklist"]')).toHaveCount(2);
      await expect.poll(() => page.locator('img[alt*="Opening shift checklist"]').evaluateAll((imgs) => imgs.every((img) => (img as HTMLImageElement).complete && (img as HTMLImageElement).naturalWidth > 0))).toBe(true);
      await expect(page.getByRole('heading', { name: /All my checklists|Все мои листы/ })).toBeVisible();
      await expectNoPageOverflow(page);
      if (width <= 375) await expectTouchTargets(page);
      await expectVisualMatch(page, `learner-pinned-checklists-${width}`);
    });

    test('keeps the manager team dashboard responsive', async ({ page }) => {
      await installManagerMocks(page);
      await page.goto('/manager/dashboard');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expectNoPageOverflow(page);
      if (width <= 375) await expectTouchTargets(page);
      await expectVisualMatch(page, `manager-dashboard-${width}`);
    });

    test('keeps the manager checklist analytics dashboard responsive', async ({ page }) => {
      await installManagerChecklistsAnalyticsMocks(page);
      await page.goto('/manager/checklists');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.getByText('Responsive One')).toBeVisible();
      await expectNoPageOverflow(page);
      if (width <= 375) await expectTouchTargets(page);
      await expectVisualMatch(page, `manager-checklist-analytics-${width}`);
    });

    for (const role of ['admin', 'manager'] as const) {
      test(`keeps the ${role} manager breakdown responsive`, async ({ page }) => {
        await installManagerReportMocks(page, role);
        if (role === 'admin') {
          await page.goto('/admin/checklists/sessions');
          await page.getByRole('button', { name: 'Ещё действия', exact: true }).click();
          await page.getByRole('menuitem', { name: 'Аналитика чек-листов', exact: true }).click();
        } else await page.goto('/manager/checklists');
        const section = page.locator('section[aria-labelledby="manager-checklists-managers"]');
        await expect(section.getByText('=Alice Manager', { exact: true })).toBeVisible();
        if (role === 'manager') {
          await page.getByLabel('Руководитель', { exact: true }).selectOption(reportManagerA);
          await expect(section.getByText('Bob Manager', { exact: true })).toHaveCount(0);
        }
        await expectNoPageOverflow(page);
        if (width <= 375) await expectTouchTargets(page);
        if (role === 'admin' && width > 860) {
          // The desktop admin shell scrolls internally: a full-page screenshot only
          // paints its first viewport. Capture the report after actually reaching it.
          await section.scrollIntoViewIfNeeded();
          await expect(section).toBeInViewport();
          await page.waitForLoadState('networkidle');
          await expect(section).toHaveScreenshot(`${role}-checklist-manager-report-${width}.png`);
        } else await expectVisualMatch(page, `${role}-checklist-manager-report-${width}`);
      });
    }

    for (const role of ['learner', 'instructor'] as const) {
      test(`keeps ${role} criterion-scale answers responsive`, async ({ page }) => {
        await openCriterionScalePage(page, role);
        await page.getByRole('radio', { name: /\bNo\b/ }).click();
        await expect(page.getByRole('radio', { name: /\bNo\b/ })).toBeChecked();
        await expectNoPageOverflow(page);
        if (width <= 375) await expectTouchTargets(page);
        await expectVisualMatch(page, `${role}-criterion-scale-answer-${width}`);
      });
    }

    for (const role of ['admin', 'instructor'] as const) {
      test(`keeps the ${role} session employee import preview responsive`, async ({ page }) => {
        await previewSessionImportPage(page, role);
        await expectNoPageOverflow(page);
        if (width <= 375) await expectTouchTargets(page);
        await expectVisualMatch(page, `${role}-session-employee-import-${width}`);
      });
    }

    test.describe('session management role shells (PR 360б)', () => {
      test.use({ timezoneId: 'UTC' });
      for (const role of ['instructor', 'mentor'] as const) {
        test(`keeps the ${role} management list, dialogs and report responsive`, async ({ page }) => {
          test.setTimeout(60_000);
          await openManagementList(page, role);
          await expectNoPageOverflow(page);
          if (width <= 375) await expectTouchTargets(page);
          await expectVisualMatch(page, `${role}-management-sessions-list-${width}`, true);

          const edit = await openManagementEdit(page);
          await expectNoPageOverflow(page);
          if (width <= 375) await expectTouchTargets(page);
          await expectVisualMatch(page, `${role}-management-session-edit-${width}`, true);
          await page.keyboard.press('Escape');
          await expect(edit).not.toBeVisible();

          const wizard = await openManagementWizard(page);
          await expectNoPageOverflow(page);
          if (width <= 375) await expectTouchTargets(page);
          await expectVisualMatch(page, `${role}-management-session-create-${width}`, true);
          await page.keyboard.press('Escape');
          await expect(wizard).not.toBeVisible();

          await openManagementReport(page, role);
          await expectNoPageOverflow(page);
          if (width <= 375) await expectTouchTargets(page);
          await expect(page.getByRole('button', { name: 'Скачать сводку (Excel)', exact: true })).toBeEnabled();
          await expectVisualMatch(page, `${role}-management-session-report-${width}`, true, { maxDiffPixels: 3000 });
        });
      }
    });

    test('keeps the instructor dashboard responsive', async ({ page }) => {
      await installInstructorMocks(page);
      await page.goto('/instructor/dashboard');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expectNoPageOverflow(page);
      if (width <= 375) await expectTouchTargets(page);
      await expectVisualMatch(page, `instructor-dashboard-${width}`);
    });

    test('keeps the instructor mobile observer conduct screen responsive', async ({ page }) => {
      await installInstructorConductMocks(page, true);
      await page.clock.setFixedTime(new Date('2026-02-01T09:10:00.000Z'));
      await page.goto('/instructor/checklists/sessions');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.getByText('Opening shift checklist').first()).toBeVisible();
      await expectNoPageOverflow(page);
      if (width <= 375) await expectTouchTargets(page);
      await expectVisualMatch(page, `instructor-checklist-sessions-list-${width}`);

      await page.getByRole('button', { name: /Leo Learner/ }).click();
      await expect(page.getByRole('button', { name: 'Пауза' })).toBeVisible();
      await expectNoPageOverflow(page);
      if (width <= 375) await expectTouchTargets(page);
      await expectVisualMatch(page, `instructor-checklist-session-conduct-${width}`);
      if (width <= 768) {
        await page.getByRole('button', { name: 'Обзор листа', exact: true }).click();
        await expect(page.getByRole('region', { name: 'Обзор листа', exact: true })).toContainText('Обработано 2 из 3');
        await expectNoPageOverflow(page);
        if (width <= 375) await expectTouchTargets(page);
        await expectVisualMatch(page, `instructor-checklist-session-overview-${width}`);
      }
    });

    // PR 508: dictation is on (a fake speech recognition: the real one needs the internet and a microphone): the phrase heard so far and a refused microphone.
    test('keeps the dictation into the comment responsive', async ({ page }) => {
      await page.addInitScript(() => {
        type Handlers = { onresult?: (event: unknown) => void; onerror?: (event: { error: string }) => void; onend?: () => void };
        const state: { last: Handlers | null } = { last: null };
        class FakeRecognition implements Handlers {
          onresult?: Handlers['onresult']; onerror?: Handlers['onerror']; onend?: Handlers['onend'];
          constructor() { state.last = this; }
          start() {}
          stop() { this.onend?.(); }
          abort() {}
        }
        Object.assign(window, {
          SpeechRecognition: FakeRecognition, webkitSpeechRecognition: FakeRecognition,
          __say: (text: string, isFinal: boolean) => { const list = [Object.assign([{ transcript: text }], { isFinal, length: 1 })]; state.last?.onresult?.({ resultIndex: 0, results: Object.assign(list, { length: 1 }) }); },
          __fail: (error: string) => { state.last?.onerror?.({ error }); state.last?.onend?.(); },
        });
      });
      await installInstructorConductMocks(page, true);
      await page.clock.setFixedTime(new Date('2026-02-01T09:10:00.000Z'));
      await page.goto('/instructor/checklists/sessions');
      await page.getByRole('button', { name: /Leo Learner/ }).click();
      await page.getByRole('button', { name: 'Диктовать' }).first().click();
      await page.evaluate(() => { const w = window as unknown as { __say: (text: string, isFinal: boolean) => void }; w.__say('Порядок на кассе', true); w.__say('чек не выдали', false); });
      await expect(page.getByRole('button', { name: 'Остановить' })).toBeVisible();
      await expectNoPageOverflow(page);
      if (width <= 375) await expectTouchTargets(page);
      await expectVisualMatch(page, `dictation-recording-${width}`);
      await page.evaluate(() => (window as unknown as { __fail: (code: string) => void }).__fail('not-allowed'));
      await expect(page.getByRole('alert').filter({ hasText: 'Нет доступа к микрофону' })).toBeVisible();
      await expectNoPageOverflow(page);
      await expectVisualMatch(page, `dictation-refused-${width}`);
    });

    // PR 510: "Record sound" next to the dictation, with a finished recording waiting to be sent (a fake recorder; the native player is masked, its time differs from run to run).
    test('keeps the voice recording of the comment responsive', async ({ page }) => {
      await page.addInitScript(fakeRecorder);
      await installInstructorConductMocks(page, true);
      // PR 511: sound recording is on in this organization.
      await page.route('**/api/v1/checklist-instances/*/voice-settings', (route) => route.fulfill({ json: { dictation: true, voiceNotes: true, maxSeconds: 120, perComment: 3 } }));
      await page.clock.setFixedTime(new Date('2026-02-01T09:10:00.000Z'));
      await page.goto('/instructor/checklists/sessions');
      await page.getByRole('button', { name: /Leo Learner/ }).click();
      await page.getByRole('button', { name: 'Записать звук' }).first().click();
      await expect(page.getByRole('button', { name: 'Остановить запись' })).toBeVisible();
      await page.clock.setFixedTime(new Date('2026-02-01T09:10:02.000Z')); // the clock is frozen: two seconds pass at once
      await page.getByRole('button', { name: 'Остановить запись' }).click();
      await expect(page.getByLabel('Новая запись, ещё не отправлена')).toBeVisible();
      await expectNoPageOverflow(page);
      if (width <= 375) await expectTouchTargets(page);
      // On a wide screen the page scrolls inside the shell, where the clicks leave it at a different place from run to run: the recording is put in the middle first.
      await page.getByLabel('Новая запись, ещё не отправлена').evaluate((node) => node.scrollIntoView({ block: 'center' }));
      await expectVisualMatch(page, `voice-recording-${width}`, false, { mask: [page.locator('audio')] });
    });

    // PR 512: the reviewer's comment with dictation and sound, and the learner's recording above it (the native player is masked).
    test('keeps the reviewer comment with dictation and sound responsive', async ({ page }) => {
      await page.addInitScript(fakeRecorder);
      await page.addInitScript(fakeRecognition);
      await page.clock.setFixedTime(new Date('2026-02-01T09:10:00.000Z'));
      await openReviewVoice(page);
      await expect(page.getByLabel(/Запись голоса 1/)).toBeVisible();
      await expect(page.getByRole('button', { name: 'Записать звук' })).toBeVisible();
      await expectNoPageOverflow(page);
      await expectVisualMatch(page, `review-voice-${width}`, false, { mask: [page.locator('audio')] });
    });

    for (const role of ['learner', 'manager'] as const) {
      test(`keeps the ${role} assigned-observer block and conduct screen responsive`, async ({ page }) => {
        if (role === 'learner') await installLearnerMocks(page);
        else await installManagerMocks(page);
        await installInstructorConductMocks(page, false, role);
        await page.route('**/api/v1/checklists/free', (route) => route.fulfill({ json: [] }));
        await page.route('**/api/v1/checklist-instances/mine', (route) => route.fulfill({ json: [] }));
        await page.route('**/api/v1/checklist-sessions?**', (route) => route.fulfill({ json: paginated([]) }));
        await page.clock.setFixedTime(new Date('2026-02-01T09:10:00.000Z'));
        await page.goto(role === 'learner' ? '/learn/checklists' : '/manager/team');
        const block = page.getByRole('region', { name: 'Сессии к проведению' });
        await expect(block.getByText('Opening shift checklist')).toBeVisible();
        await expectNoPageOverflow(page);
        await page.waitForLoadState('networkidle');
        await expect.soft(page).toHaveScreenshot(`${role}-observer-block-${width}.png`, { fullPage: true });
        await block.getByRole('button', { name: /Leo Learner/ }).click();
        await expect(page.getByRole('button', { name: 'Пауза', exact: true })).toBeVisible();
        await expect(page.getByRole('button', { name: 'Новая сессия', exact: true })).toHaveCount(0);
        await expectNoPageOverflow(page);
        if (width <= 375) await expectTouchTargets(page);
        await page.waitForLoadState('networkidle');
        await expect.soft(page).toHaveScreenshot(`${role}-observer-conduct-${width}.png`, { fullPage: true });
        // The learner shell has a fixed mobile nav: actions must remain clickable after scrolling.
        await page.getByRole('button', { name: 'Далее', exact: true }).click();
        await expect(page.getByRole('heading', { name: 'Структурированная обратная связь', exact: true })).toBeVisible();
      });
    }

    test('keeps the observer pre-start screen with past sessions responsive', async ({ page }) => {
      await installInstructorConductMocks(page);
      const scheduledSession: Record<string, unknown> = {
        id: 'session-2', organizationId: 'visual-org', instanceId: 'instance-1', observerId: 'visual-instructor', status: 'scheduled', version: 1,
        scheduledAt: '2026-02-10T09:00:00.000Z', durationMinutes: null, startedAt: null, pausedAt: null, locationCapturePolicy: 'off', timezone: 'UTC', overdue: false,
        strengths: null, developmentAreas: null, nextSteps: null, observerUnavailableReason: null, observerUnavailableAt: null,
        createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
        checklist: { id: 'checklist-1', title: 'Opening shift checklist' },
        learner: { id: 'learner-1', firstName: 'Leo', lastName: 'Learner', email: 'learner@example.invalid' },
        observer: { id: 'visual-instructor', firstName: 'Visual', lastName: 'Instructor', email: 'instructor@example.invalid' },
        result: { instanceStatus: 'assigned', percentage: null, passed: null, scored: null, visible: true },
      };
      const pastSession: Record<string, unknown> = {
        ...scheduledSession, id: 'session-0', status: 'completed', version: 4, scheduledAt: '2026-01-10T09:00:00.000Z', startedAt: '2026-01-10T09:05:00.000Z',
        strengths: 'Чётко проводит передачу смены', developmentAreas: 'Скорость работы на кассе',
        result: { instanceStatus: 'completed', percentage: 85, passed: true, scored: true, visible: true },
      };
      await page.route('**/api/v1/checklist-sessions/session-2{,/conduct}', (route) => route.fulfill({ json: scheduledSession }));
      await page.route('**/api/v1/checklist-sessions{,/to-conduct}?**', (route) => route.fulfill({
        json: paginated(route.request().url().includes('status=completed') ? [pastSession] : [scheduledSession]),
      }));
      await page.goto('/instructor/checklists/sessions/session-2');
      await expect(page.getByRole('heading', { name: 'Прошлые сессии' })).toBeVisible();
      await expect(page.getByText('Скорость работы на кассе')).toBeVisible();
      await expectNoPageOverflow(page);
      if (width <= 375) await expectTouchTargets(page);
      await expectVisualMatch(page, `instructor-checklist-session-prestart-${width}`);
    });

    test('keeps the observer creation wizard responsive with the caller fixed', async ({ page }) => {
      await installInstructorConductMocks(page);
      await page.route('**/api/v1/checklist-sessions/participants**', (route) => route.fulfill({
        json: paginated([{ id: 'learner-1', firstName: 'Leo', lastName: 'Learner', email: 'learner@example.invalid', position: null }]),
      }));
      await page.goto('/instructor/checklists/sessions');
      await page.getByRole('button', { name: 'Новая сессия', exact: true }).click();
      await expect(page.getByRole('checkbox', { name: /^Leo Learner/ })).toBeVisible();
      await expect(page.getByRole('dialog')).toContainText('Эту сессию проведёте вы.');
      await expect(page.getByRole('button', { name: 'Сменить наблюдателя' })).toHaveCount(0);
      await expectNoPageOverflow(page);
      if (width <= 375) await expectTouchTargets(page);
      await expectVisualMatch(page, `instructor-checklist-sessions-wizard-${width}`);
    });

    test('keeps the admin course builder and its add-lesson dialog responsive', async ({ page }) => {
      await installCourseBuilderMocks(page);
      await page.goto('/admin/courses/course-1');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expectNoPageOverflow(page);
      if (width <= 375) await expectTouchTargets(page);

      await page.getByRole('button', { name: /Добавить урок/ }).click();
      await expect(page.getByRole('heading', { name: 'Добавить урок' })).toBeVisible();
      await expectNoPageOverflow(page);

      const dialogFits = await page.evaluate(() => {
        const dialog = document.querySelector('dialog.admin-dialog');
        if (!dialog) return false;
        const rect = dialog.getBoundingClientRect();
        return rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight;
      });
      expect(dialogFits).toBe(true);
      await expectVisualMatch(page, `admin-course-builder-${width}`);
    });

    test('keeps the observer sheet preview responsive', async ({ page }) => {
      await openPreviewBuilder(page);
      const dialog = await openSheetPreview(page);
      await expectNoPageOverflow(page);
      expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
      expect(await dialog.evaluate((node) => {
        const box = node.getBoundingClientRect();
        return { x: box.x, y: box.y, width: box.width, height: box.height };
      })).toEqual({ x: 0, y: 0, width, height });
      // Capture the actual viewport: fullPage temporarily enlarges the viewport to
      // the inert builder's height and changes a fixed dialog's dimensions. The
      // new captures use a 3000-pixel budget so scrolling to another block cannot
      // pass against a duplicate header baseline under the legacy 30000 budget.
      await expectVisualMatch(page, `checklist-preview-header-${width}`, true, { fullPage: false, maxDiffPixels: 3000 });
      await dialog.getByRole('radiogroup').first().evaluate((node) => node.parentElement?.scrollIntoView({ block: 'start' }));
      expect(await dialog.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);
      await expectVisualMatch(page, `checklist-preview-criteria-${width}`, true, { fullPage: false, maxDiffPixels: 3000 });
      await dialog.getByRole('button', { name: 'Сбросить', exact: true }).scrollIntoViewIfNeeded();
      await expectVisualMatch(page, `checklist-preview-feedback-${width}`, true, { fullPage: false, maxDiffPixels: 3000 });
    });

    test('keeps the admin checklist builder responsive', async ({ page }) => {
      await installChecklistBuilderMocks(page);
      await showChecklistsAsTable(page);
      await page.goto('/admin/checklists');
      await expect(page.getByRole('heading', { name: 'Чек-листы' })).toBeVisible();
      await expectNoPageOverflow(page);
      if (width <= 375) await expectTouchTargets(page);
      // Baseline for the plain list view (PR 294 UI foundation) -- previously only the builder
      // (edit-mode) surface below had a baseline, so PR 295+'s new sessions tab/screens next to
      // this list had nothing to diff their shared shell/header/table against.
      await expectVisualMatch(page, `admin-checklists-list-${width}`);

      // UI refresh PR 311: at <=860px row actions live in the row's responsive details.
      if (width <= 860) await page.getByRole('button', { name: /Opening shift checklist$/ }).click();
      await page.getByRole('button', { name: 'Редактировать' }).click();
      await expect(page.getByRole('heading', { name: 'Opening shift checklist' })).toBeVisible();
      // Assert the actual builder surface rendered -- not just the header -- so this test
      // can't silently degrade into only checking the outer page shell. PR 317 replaced the old
      // flex `.admin-checklist-item` rows with a `.admin-criteria-row` table (excluding its own
      // header row, which shares the base class).
      const itemRows = page.locator('.admin-criteria-row:not(.admin-criteria-row--head)');
      await expect(itemRows).toHaveCount(3);
      await expect(itemRows.nth(0).locator('.admin-criteria-row__text')).toHaveText('Turn on the lights and equipment');
      await expect(itemRows.nth(1).locator('.admin-criteria-row__text')).toHaveText('Check the temperature log');
      await expect(itemRows.nth(2).locator('.admin-criteria-row__text')).toHaveText('Restock the front counter');
      await expect(page.getByRole('button', { name: /Критерий/ }).first()).toBeVisible();
      await expectNoPageOverflow(page);
      if (width <= 375) await expectTouchTargets(page);
      await expectVisualMatch(page, `admin-checklist-builder-${width}`);
    });

    test('keeps the evaluation scale editor responsive', async ({ page }) => {
      await installChecklistBuilderMocks(page);
      await showChecklistsAsTable(page);
      await page.goto('/admin/checklists');
      await expect(page.getByRole('heading', { name: 'Чек-листы' })).toBeVisible();
      if (width <= 860) await page.getByRole('button', { name: /Opening shift checklist$/ }).click();
      await page.getByRole('button', { name: 'Редактировать' }).click();
      await page.getByRole('button', { name: 'Ещё действия', exact: true }).click();
      await page.getByRole('menuitem', { name: 'Оценочные шкалы' }).click();
      await page.getByRole('button', { name: 'Новая шкала' }).click();
      const dialog = page.getByRole('dialog', { name: 'Новая шкала' });
      await expect(dialog.getByLabel('Название уровня 2')).toBeVisible();
      const dialogFits = await dialog.evaluate((node) => {
        const rect = node.getBoundingClientRect();
        return rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight;
      });
      expect(dialogFits).toBe(true);
      await expectNoPageOverflow(page);
      if (width <= 375) await expectTouchTargets(page);
      await expectVisualMatch(page, `admin-checklist-scale-editor-${width}`);
    });

    test('keeps the admin checklist sessions list and wizard responsive', async ({ page }) => {
      await installChecklistSessionsMocks(page);
      // PR 360в: this admin is not an observer here, so the queue block stays hidden and the baseline is unchanged.
      await page.route('**/api/v1/checklist-sessions/to-conduct?**', (route) => route.fulfill({ json: paginated([]) }));
      await page.goto('/admin/checklists/sessions');
      // PR 318: the page's own <h1> now reads "Обучающие сессии" ("Training sessions") -- the
      // breadcrumb/nav-tab strip keep the shorter "Сессии" label.
      await expect(page.getByRole('heading', { name: 'Обучающие сессии' })).toBeVisible();
      await expect(page.getByText('Opening shift checklist')).toBeVisible();
      await expectNoPageOverflow(page);
      // Hidden horizontal overflow must not conceal the primary action on wide screens.
      const createButtonBounds = await page.getByRole('button', { name: /Новая сессия/ }).boundingBox();
      expect(createButtonBounds).not.toBeNull();
      expect(createButtonBounds!.x).toBeGreaterThanOrEqual(0);
      expect(createButtonBounds!.x + createButtonBounds!.width).toBeLessThanOrEqual(width);
      if (width <= 375) await expectTouchTargets(page);
      await expectVisualMatch(page, `admin-checklist-sessions-list-${width}`);

      await page.getByRole('button', { name: /Новая сессия/ }).click();
      await expect(page.getByRole('heading', { name: 'Новая сессия' })).toBeVisible();
      await expectNoPageOverflow(page);

      const dialogFits = await page.evaluate(() => {
        const dialog = document.querySelector('dialog.ds-wizard-dialog');
        if (!dialog) return false;
        const rect = dialog.getBoundingClientRect();
        return rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight;
      });
      expect(dialogFits).toBe(true);
      await expectVisualMatch(page, `admin-checklist-sessions-wizard-${width}`);
    });

    test('keeps observer eligibility settings responsive', async ({ page }) => {
      await installChecklistSessionsMocks(page);
      await page.route('**/api/v1/checklist-sessions/to-conduct?**', (route) => route.fulfill({ json: paginated([]) }));
      await page.route('**/api/v1/checklists/workplace-settings', (route) => route.fulfill({ json: {
        organizationId: 'visual-org', moduleEnabled: true, highPerformanceThreshold: 90, lowThreshold: null,
        resultColors: { low: '#C62828', mid: '#F9A825', high: '#2E7D32' },
        defaultGeolocationPolicy: 'off', feedbackVisibility: 'after_completion', updatedAt: null,
        observerEligibility: 'selected_roles', observerRoles: ['instructor', 'manager', 'admin'],
        observerUserIds: [], selectedObserverUsers: [],
      } }));
      await page.route('**/api/v1/users?*', (route) => route.fulfill({ json: {
        items: [{ id: 'candidate-1', firstName: 'Елена', lastName: 'Наблюдатель', email: 'observer@example.invalid', status: 'active' }],
        total: 1, page: 1, pageSize: 20,
      } }));
      await page.goto('/admin/checklists/sessions');
      await page.getByRole('button', { name: 'Ещё действия', exact: true }).click();
      await page.getByRole('menuitem', { name: /Настройки/ }).click();
      const dialog = page.getByRole('dialog');
      await expect(dialog.getByText('Кто может быть наблюдателем')).toBeVisible();
      await expect(dialog.getByRole('group', { name: 'Разрешённые роли', exact: true }).getByRole('checkbox', { name: 'Инструктор', exact: true })).toBeChecked();
      await expectNoPageOverflow(page);
      await page.waitForLoadState('networkidle');
      await expect.soft(page).toHaveScreenshot(`admin-checklist-observer-roles-${width}.png`, { fullPage: true });
      await dialog.getByLabel('Выбор наблюдателей').selectOption('selected_users');
      const person = dialog.getByRole('checkbox', { name: 'Елена Наблюдатель (observer@example.invalid)', exact: true });
      await expect(person).toBeVisible();
      await person.scrollIntoViewIfNeeded();
      await expectNoPageOverflow(page);
      await page.waitForLoadState('networkidle');
      await expect.soft(page).toHaveScreenshot(`admin-checklist-observer-people-${width}.png`, { fullPage: true });
    });

    test('keeps the admin session report responsive', async ({ page }) => {
      await installChecklistSessionReportMocks(page);
      await page.goto('/admin/checklists/sessions/session-1');
      // The breadcrumb also renders this text but collapses on narrow viewports -- the <h1> is
      // the one guaranteed-visible occurrence at every width.
      await expect(page.getByRole('heading', { level: 1, name: 'Opening shift checklist' })).toBeVisible();
      // PR 322: the Summary tab's "Final result" KPI card shows the percentage and a
      // Passed/Not passed badge separately, not "92% ✓" inline.
      await expect(page.getByText('92%', { exact: true })).toBeVisible();
      await expectNoPageOverflow(page);
      if (width <= 375) await expectTouchTargets(page);
      await expect(page.getByRole('button', { name: 'Скачать сводку (Excel)', exact: true })).toBeEnabled();
      await expectVisualMatch(page, `admin-checklist-session-report-${width}`, false, { maxDiffPixels: 3000 });
      await page.getByRole('button', { name: 'Пересчитать', exact: true }).click();
      const recalculate = page.getByRole('dialog');
      await recalculate.getByRole('combobox', { name: 'Формула', exact: true }).selectOption('criteria');
      await recalculate.getByLabel('Причина пересчёта').fill('Проверка формулы по критериям');
      await expectNoPageOverflow(page);
      if (width <= 375) await expectTouchTargets(page);
      await expectVisualMatch(page, `admin-checklist-recalculate-formula-${width}`, false, { maxDiffPixels: 3000 });
    });
  });
}

test('remains usable at 200% browser zoom', async ({ page }) => {
  await page.setViewportSize({ width: 320, height });
  const getRefreshRequests = await installGuestMock(page);
  await page.goto('/');
  const client = await page.context().newCDPSession(page);
  await client.send('Emulation.setPageScaleFactor', { pageScaleFactor: 2 });
  await expectNoPageOverflow(page);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect.poll(getRefreshRequests).toBeGreaterThan(0);
});

for (const width of [375, 1440]) test(`longread exercise reader is responsive at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height }); await exerciseReaderServer({ direction: width === 375 ? 'rtl' : 'ltr' }).attach(page);
  await expectNoPageOverflow(page);
  await expectVisualMatch(page, `longread-exercise-reader-${width}`, false, { fullPage: false, maxDiffPixels: 3000 });
  await page.getByRole('region', { name: 'Exercise 4', exact: true }).scrollIntoViewIfNeeded();
  await expectVisualMatch(page, `longread-exercise-matching-${width}`, false, { fullPage: false, maxDiffPixels: 3000 });
});
for (const role of ['admin', 'instructor'] as const) for (const width of [375, 1440]) test(`${role} longread exercise authoring is responsive at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height }); await exerciseEditorServer(3).attach(page, { role });
  await page.locator('.lr-block-label').first().click();
  await page.getByRole('button', { name: 'Изменить вопрос', exact: true }).click();
  await page.getByRole('region', { name: 'Редактор вопроса', exact: true }).scrollIntoViewIfNeeded();
  await expectNoPageOverflow(page);
  await expectVisualMatch(page, `${role}-longread-exercise-editor-${width}`, false, { fullPage: false, maxDiffPixels: 3000 });
});

for (const width of [375, 1440]) test(`longread Continue and server progress at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height }); await progressReaderServer({ fileUnavailable: true }).attach(page);
  await expectNoPageOverflow(page); await expectVisualMatch(page, `longread-progress-reader-${width}`, false, { maxDiffPixels: 3000 });
});
for (const role of ['admin', 'instructor'] as const) for (const width of [375, 1440]) test(`${role} longread Continue editor at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height }); await continueEditorServer().attach(page, { role });
  await page.locator('.lr-block-label').first().click();
  await page.getByLabel('Условие продолжения', { exact: true }).scrollIntoViewIfNeeded();
  await expectNoPageOverflow(page); await expectVisualMatch(page, `${role}-longread-continue-editor-${width}`, false, { fullPage: false, maxDiffPixels: 3000 });
});
for (const width of [375, 1440]) test(`admin longread progress report at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height }); await openProgressReport(page);
  await page.getByRole('region', { name: 'Состояние прохождения' }).first().scrollIntoViewIfNeeded();
  await expectNoPageOverflow(page); await expectVisualMatch(page, `admin-longread-progress-report-${width}`, false, { fullPage: false, maxDiffPixels: 3000 });
});

for (const width of [375, 1440]) for (const screen of ['list', 'detail'] as const) test(`scale library ${screen} at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height }); await scaleLibraryServer().attach(page, screen === 'detail' ? '/quality' : '');
  await expectNoPageOverflow(page); await expectVisualMatch(page, `scale-library-${screen}-${width}`, false, { fullPage: screen === 'detail', maxDiffPixels: 3000 });
});

for (const width of [375, 1440]) for (const screen of ['builder', 'answer-set', 'conduct'] as const) test(`configurable feedback ${screen} at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height }); await page.clock.setFixedTime(new Date('2026-01-01T00:05:00Z'));
  if (screen === 'builder') await openFeedbackBuilder(page);
  else if (screen === 'answer-set') await answerSetServer().attach(page, '/readiness');
  else await openFeedbackConduct(page);
  await expectNoPageOverflow(page);
  if (screen === 'builder') await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  if (screen === 'builder' && width > 860) {
    // The admin shell scrolls inside main; fullPage would reset it and capture the sheet header.
    await page.locator('.admin-feedback-block').evaluate((element) => element.scrollIntoView({ block: 'start' }));
    await expectVisualMatch(page, `checklist-feedback-${screen}-${width}`, true, { fullPage: false, maxDiffPixels: 3000 });
    await page.getByRole('combobox', { name: 'Режим выбора', exact: true }).scrollIntoViewIfNeeded();
    await expectVisualMatch(page, `checklist-feedback-builder-details-${width}`, true, { fullPage: false, maxDiffPixels: 3000 });
  } else {
    // A full-page capture must start at the top, otherwise Chromium paints hidden fixed skip links mid-page.
    if (screen === 'builder') await page.evaluate(() => window.scrollTo(0, 0));
    await expectVisualMatch(page, `checklist-feedback-${screen}-${width}`, false, { maxDiffPixels: 3000 });
  }
});

for (const width of [320, 390, 1440]) test(`checklist text formatting window at ${width}px`, async ({ page }) => {
  const { openFormattingPopup } = await import('../fixtures/checklist-formatting.js');
  await page.setViewportSize({ width, height });
  const { popup } = await openFormattingPopup(page);
  await expectNoPageOverflow(page);
  await expect(popup).toHaveScreenshot(`checklist-text-formatting-${width}.png`, { maxDiffPixels: 3000 });
});

for (const width of [320, 1440]) test(`checklist numbering disabled at ${width}px`, async ({ page }) => {
  const { openUnnumberedPreview } = await import('../fixtures/checklist-numbering.js');
  await page.setViewportSize({ width, height });
  const { dialog } = await openUnnumberedPreview(page);
  await expectNoPageOverflow(page);
  await expect(dialog).toHaveScreenshot(`checklist-numbering-disabled-${width}.png`, { maxDiffPixels: 3000 });
});

for (const width of [320, 1440]) test(`completed learner result is percent-only at ${width}px`, async ({ page }) => {
  const { openCompletedResultPreview } = await import('../fixtures/checklist-learner-result.js');
  await page.setViewportSize({ width, height });
  const { result } = await openCompletedResultPreview(page);
  await expectNoPageOverflow(page);
  await expect(result).toHaveScreenshot(`checklist-learner-result-${width}.png`, { maxDiffPixels: 3000 });
});

for (const width of [320, 1440]) test(`checklist author rich text preview at ${width}px`, async ({ page }) => {
  const { previewSheet } = await import('../fixtures/checklist-preview.js');
  const sheet = previewSheet();
  sheet.title = '<strong>Лист наблюдения</strong>';
  sheet.items = sheet.items.slice(0, 1).map((item) => ({ ...item, text: '<em>Проверить маркировку</em>' }));
  sheet.itemGroups = sheet.itemGroups!.slice(0, 1).map((group) => ({ ...group, title: '<span style="color:#1D4ED8">Подготовка</span>' }));
  await page.setViewportSize({ width, height });
  await openPreviewBuilder(page, sheet);
  await page.getByRole('button', { name: 'Выполнение', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Лист наблюдения', exact: true })).toBeVisible();
  await expectNoPageOverflow(page);
  await expectVisualMatch(page, `checklist-rich-author-${width}`, true, { fullPage: false, maxDiffPixels: 3000 });
});

// PR 466: the card «Доступ по ссылке и QR-коду» of a free published sheet, switched on for everyone (the QR code is deterministic).
for (const width of [375, 1440]) test(`checklist public access card is responsive at ${width}px`, async ({ page }) => {
  const sheet = previewSheet();
  Object.assign(sheet, { status: 'published', accessMode: 'free', title: 'Receiving 5S' });
  await page.setViewportSize({ width, height });
  const state = { checklistId: sheet.id, access: 'everyone', guestNameRequired: true, guestPhotosAllowed: false, dailyLimit: 200, eligible: true, hasLink: true, changedAt: null, changedBy: null, token: 'k3Jf9QxLw2Zp7VbN4mTa8RcYd6HsUe0G' };
  await openPreviewBuilder(page, sheet, 'ru', [], async (route, path) => {
    if (!path.endsWith('/public-access')) return false;
    await route.fulfill({ json: state });
    return true;
  });
  await page.locator('#checklist-tab-settings').click();
  const card = page.getByTestId('public-access-card');
  await card.getByTestId('public-access-qr').locator('img').waitFor();
  await expectNoPageOverflow(page);
  await page.waitForLoadState('networkidle');
  await expect(card).toHaveScreenshot(`checklist-public-access-${width}.png`, { maxDiffPixels: 3000 });
});

// PR 467: the page of the link and QR code, `/c/:token`: the front page (name and code) and the pass with the code before sending.
for (const width of [390, 1280]) test(`checklist public page is responsive at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height });
  await openPublicPage(page);
  await page.getByRole('img', { name: /Картинка с кодом/ }).waitFor();
  await expectNoPageOverflow(page);
  await expectVisualMatch(page, `checklist-public-front-${width}`, false, { fullPage: true, maxDiffPixels: 3000 });
  await page.getByLabel('Ваше имя').fill('Айдос Нурланов');
  await page.getByLabel('Код с картинки').fill(GOOD_CODE);
  await page.getByRole('button', { name: 'Начать', exact: true }).click();
  await page.getByText('Проходы свободны').waitFor();
  await page.getByRole('img', { name: /Картинка с кодом/ }).waitFor();
  await expectNoPageOverflow(page);
  await expectVisualMatch(page, `checklist-public-pass-${width}`, false, { fullPage: true, maxDiffPixels: 3000 });
});

for (const width of [390, 1280]) for (const screen of ['courses', 'checklists'] as const) {
  test(`analytics user field controls in ${screen} at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    if (screen === 'courses') await installCourseAnalyticsMocks(page, 'admin');
    else await installSheetAnalyticsMocks(page, 'admin');
    await installAnalyticsUserFieldMocks(page);
    // PR 518: the user fields filter is hidden by default in checklist analytics; this saved set shows it.
    if (screen === 'checklists') await page.route('**/api/v1/checklists/analytics/filter-set', (route) => route.fulfill({ json: { user: ['period', 'sheets', 'userFields'], organization: null } }));
    await page.goto(screen === 'courses' ? '/admin/results/courses' : '/admin/checklists/sheet-analytics');
    if (screen === 'checklists') await page.getByRole('button', { name: /^Ещё фильтры/ }).click();
    const fields = page.getByRole('group', { name: 'Поля пользователя' });
    await fields.getByRole('combobox', { name: 'Поле', exact: true }).selectOption('work_schedule');
    await fields.getByRole('combobox', { name: 'Значение', exact: true }).selectOption('2-2');
    await expectNoPageOverflow(page);
    await expectVisualMatch(page, `analytics-user-fields-${screen}-${width}`, false, { maxDiffPixels: 3000 });
  });
}

for (const width of [390, 1280]) test(`badge scan screen is responsive at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height }); await installBadgeMocks(page, newBadgeState());
  await page.goto('/badge');
  await expect(page.getByLabel('Код бейджа')).toBeVisible();
  await expectNoPageOverflow(page);
  await expectVisualMatch(page, `badge-scan-${width}`, false, { maxDiffPixels: 3000 });
});

for (const width of [390, 1280]) test(`badge PIN pad is responsive at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height }); await installBadgeMocks(page, newBadgeState());
  await page.goto(`/badge#${badgeToken}`);
  await expect(page.getByRole('heading', { name: 'Введите PIN' })).toBeVisible();
  await expectNoPageOverflow(page);
  await expectVisualMatch(page, `badge-pin-${width}`, false, { maxDiffPixels: 3000 });
});

for (const width of [390, 1280]) test(`employee card is responsive at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height }); await installEmployeeCardMocks(page, 'peer');
  await page.goto(`/employee-card#${badgeToken}`);
  await expect(page.getByRole('heading', { name: 'Айгуль Каримова' })).toBeVisible();
  await expectNoPageOverflow(page);
  await expectVisualMatch(page, `employee-card-${width}`, false, { maxDiffPixels: 3000 });
});

for (const width of [390, 1280]) test(`employee card warning for an unknown visitor is responsive at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height }); await installEmployeeCardMocks(page, 'anonymous');
  await page.goto(`/employee-card#${badgeToken}`);
  await expect(page.getByRole('alert')).toBeVisible();
  await expectNoPageOverflow(page);
  await expectVisualMatch(page, `employee-card-anonymous-${width}`, false, { maxDiffPixels: 3000 });
});
