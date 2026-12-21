import { AxeBuilder } from '@axe-core/playwright';
import { PrismaClient } from '@prisma/client';
import { expect, test } from '@playwright/test';

import { loginAsDemoAdmin } from '../fixtures/admin-login.js';

/** Stage 27.17: the rules that warn a manager by themselves, their journal, the notices of the administrator and the channels of a person. */
test('escalation: a rule, a check on demand, the journal, the notice and the channels', async ({ page }) => {
  test.setTimeout(180_000);
  const database = new URL(process.env.DATABASE_URL ?? '');
  if (process.env.NODE_ENV !== 'test' || !/(?:^|[_-])test(?:$|[_-])/.test(database.pathname.slice(1))
    || !['localhost', '127.0.0.1', ...(process.env.CI ? ['postgres'] : [])].includes(database.hostname)) {
    throw new Error('Escalation E2E requires a disposable test database');
  }
  const stamp = Date.now();
  const courseTitle = `E2E эскалация ${stamp}`;
  const prisma = new PrismaClient();
  try {
    const learner = await prisma.user.findFirstOrThrow({ where: { email: 'learner@demo.com' }, select: { id: true, organizationId: true } });
    await prisma.escalationLog.deleteMany({ where: { organizationId: learner.organizationId } });
    await prisma.escalationRule.deleteMany({ where: { organizationId: learner.organizationId } });
    const course = await prisma.course.create({ data: { organizationId: learner.organizationId, title: courseTitle, slug: `e2e-esc-${stamp}` } });
    await prisma.assignment.create({ data: { organizationId: learner.organizationId, courseId: course.id, userId: learner.id, status: 'assigned', dueAt: new Date(Date.now() - 5 * 86_400_000) } });
  } finally {
    await prisma.$disconnect();
  }

  await loginAsDemoAdmin(page);
  await page.goto('/admin/escalation');
  await expect(page.getByRole('heading', { name: 'Уведомления и эскалации', level: 1 })).toBeVisible();
  await expect(page.getByText('Пока ничего не отправлялось')).toBeVisible();

  // A new rule: an overdue assignment, after one day, to the administrator, in the system.
  await page.getByRole('button', { name: 'Новое правило' }).click();
  const dialog = page.getByRole('dialog', { name: 'Новое правило эскалации' });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('Событие').selectOption('overdue');
  await dialog.getByLabel('Через (дней)').fill('1');
  await dialog.getByLabel('Кому').selectOption('admin');
  await dialog.getByLabel('Как').selectOption('app');
  await dialog.getByRole('button', { name: 'Создать' }).click();
  await expect(dialog).toBeHidden();
  const row = page.locator('tbody tr', { hasText: 'Просрочено назначение' }).filter({ hasText: '1 дн.' });
  await expect(row).toBeVisible();

  // The check on demand sends the notice and writes the journal.
  await page.getByRole('button', { name: 'Проверить сейчас' }).click();
  await expect(page.getByRole('status').filter({ hasText: /Проверено: \d+/ })).toBeVisible();
  await expect(page.getByText(courseTitle).first()).toBeVisible();
  await expect(page.getByText('Отправлено').first()).toBeVisible();

  // A second check sends nothing new.
  await page.getByRole('button', { name: 'Проверить сейчас' }).click();
  await expect(page.getByRole('status').filter({ hasText: /Всё найденное уже было отправлено раньше|Отправлено: 0/ })).toBeVisible();

  // The administrator finds the notice in «Уведомления» and can read all.
  await page.goto('/admin/notifications');
  await expect(page.getByRole('heading', { name: 'Уведомления', level: 1 })).toBeVisible();
  await expect(page.getByText(courseTitle).first()).toBeVisible();
  await page.getByRole('tab', { name: /Непрочитанные/ }).click();
  await expect(page.locator('.nt-row').first()).toBeVisible();
  await page.getByRole('button', { name: 'Прочитать все' }).click();
  await expect(page.getByRole('tab', { name: 'Непрочитанные (0)' })).toBeVisible();

  // The channels are saved and stay after a reload.
  const telegram = page.getByRole('switch', { name: 'Telegram, Назначение курса' });
  const before = await telegram.isChecked();
  await telegram.click();
  await expect(telegram).toBeChecked({ checked: !before });
  await page.reload();
  await expect(page.getByRole('switch', { name: 'Telegram, Назначение курса' })).toBeChecked({ checked: !before });
  await page.getByRole('switch', { name: 'Telegram, Назначение курса' }).click();
  await expect(page.getByRole('switch', { name: 'Telegram, Назначение курса' })).toBeChecked({ checked: before });

  // Accessibility and no sideways scroll, wide and narrow.
  const audit = async () => {
    const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(result.violations.filter(({ impact }) => ['critical', 'serious', 'moderate'].includes(impact ?? '')).map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target.join(' ')) }))).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  };
  for (const width of [1440, 375]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/admin/notifications');
    await expect(page.getByRole('heading', { name: 'Каналы' })).toBeVisible();
    await audit();
    await page.goto('/admin/escalation');
    await expect(page.getByRole('heading', { name: 'Что было отправлено' })).toBeVisible();
    await audit();
  }

  // Deleting a rule asks first and then removes it.
  await page.goto('/admin/escalation');
  const mine = page.locator('tbody tr', { hasText: 'Просрочено назначение' }).filter({ hasText: '1 дн.' });
  await mine.getByRole('button', { name: /Удалить правило/ }).click();
  await expect(page.getByRole('dialog', { name: 'Удалить правило?' })).toBeVisible();
  await page.getByRole('dialog', { name: 'Удалить правило?' }).getByRole('button', { name: 'Удалить' }).click();
  await expect(mine).toHaveCount(0);
});
