import { randomUUID, scryptSync } from 'node:crypto';
import { AxeBuilder } from '@axe-core/playwright';
import { PrismaClient } from '@prisma/client';
import { expect, test, type Page } from '@playwright/test';
import { json } from '../fixtures/longread-acceptance.js';

const types = ['Один вариант', 'Несколько вариантов', 'Верно / Неверно', 'Соответствие', 'Порядок', 'Заполнение пропусков', 'Короткий ответ'];
const imageUrl = '/favicon.svg';

async function fillQuiz(page: Page, checkAccessibility = false) {
  await expect(page.getByRole('heading', { name: 'Вопрос 1', exact: true })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Вопрос 1' })).toHaveAttribute('src', imageUrl);
  await expect(page.locator('.learner-quiz__options img')).toHaveAttribute('src', imageUrl);
  const next = () => page.getByRole('button', { name: /Следующий вопрос/ }).click();
  await page.getByRole('radio', { name: 'Ответ 1' }).check();
  await next();
  await page.getByRole('checkbox', { name: 'Ответ 2' }).check();
  await next();
  await page.getByRole('radio', { name: 'Неверно', exact: true }).check();
  await next();
  await page.getByLabel('Слева 1').selectOption({ label: 'Справа 1' });
  await page.getByLabel('Слева 2').selectOption({ label: 'Справа 2' });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  if (checkAccessibility) {
    const scan = await new AxeBuilder({ page }).include('main')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(scan.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) }))).toEqual([]);
  }
  await next();
  await page.getByLabel('Позиция 1').selectOption({ label: 'Первый шаг' });
  await page.getByLabel('Позиция 2').selectOption({ label: 'Второй шаг' });
  await next();
  await page.getByRole('textbox', { name: /Пропуск 1/ }).fill('Алматы');
  await next();
  await page.getByRole('textbox', { name: 'Короткий ответ' }).fill('Café');
  await page.getByRole('button', { name: 'Отправить ответы', exact: true }).click();
  await expect(page.locator('.learner-quiz__result-score')).toContainText('100%');
}

test('resumes saved answers, grades all seven question types and finalizes timed attempts', async ({ request, browser, baseURL }) => {
  test.setTimeout(120_000);
  const database = new URL(process.env.DATABASE_URL ?? '');
  if (process.env.NODE_ENV !== 'test' || !/(?:^|[_-])test(?:$|[_-])/.test(database.pathname.slice(1))
    || !['localhost', '127.0.0.1', ...(process.env.CI ? ['postgres'] : [])].includes(database.hostname)) {
    throw new Error('Assessment questions E2E requires a disposable test database');
  }

  const db = new PrismaClient();
  const org = await db.organization.create({ data: { name: 'Question types E2E', slug: `test-${randomUUID()}` } });
  const organizationId = org.id;
  const password = 'AssessmentTypes528!';
  async function login(role: 'admin' | 'learner') {
    const salt = randomUUID();
    const actor = await db.user.create({ data: {
      organizationId, email: `${randomUUID()}@example.test`, firstName: 'Assessment', lastName: role, locale: 'ru',
      passwordHash: `scrypt:${salt}:${scryptSync(password, salt, 64).toString('hex')}`,
      memberships: { create: { organizationId, role } },
    } });
    const { accessToken } = await json<{ accessToken: string }>(request.post('/api/v1/auth/login', {
      data: { organizationId, email: actor.email, password },
    }));
    const context = await browser.newContext({ baseURL, storageState: await request.storageState(), viewport: { width: 375, height: 900 } });
    return { actor, context, headers: { Authorization: `Bearer ${accessToken}` } };
  }

  try {
    const author = await login('admin');
    try {
      const { id } = await json<{ id: string }>(request.post('/api/v1/assessments', {
        headers: author.headers, data: { organizationId, title: 'Семь типов вопросов', slug: 'seven-types' },
      }));
      const endpoint = `/api/v1/assessments/${id}`;
      const page = await author.context.newPage();
      await page.goto(`/admin/assessments/${id}/edit`);
      const editor = page.getByTestId('assessment-editor-questions');
      const questions = editor.locator(':scope > ol > li');
      for (const [index, type] of types.entries()) {
        await page.getByText('+ Новый вопрос', { exact: true }).click();
        await page.getByRole('menuitem', { name: new RegExp(`^${type}`) }).click();
        const question = questions.nth(index);
        await question.getByRole('textbox', { name: 'Текст вопроса' }).fill(`Вопрос ${index + 1}`);
        if (index < 2) {
          await question.getByLabel('Текст варианта', { exact: true }).first().fill(`Ответ ${index + 1}`);
          await question.getByLabel('Текст варианта', { exact: true }).nth(1).fill('Другой ответ');
          await question.getByLabel('Верный', { exact: true }).first().check();
          if (index === 0) {
            await question.locator('.assessment-editor-material .assessment-editor-link summary').click();
            await question.getByLabel('Ссылка на изображение вопроса').fill(imageUrl);
            await question.getByText('Картинка и материал', { exact: true }).first().click();
            await question.locator('.assessment-editor-option__more .assessment-editor-link summary').first().click();
            await question.getByLabel('Ссылка на изображение варианта').first().fill(imageUrl);
          } else {
            await question.getByText(/^Дополнительно/).click();
            await question.getByLabel('Начисление баллов').selectOption('per_option');
          }
        } else if (index === 2) {
          await question.getByRole('combobox', { name: 'Правильный ответ', exact: true }).selectOption('false');
        } else if (index === 3) {
          for (const number of [1, 2]) {
            await question.getByLabel('Левый элемент').nth(number - 1).fill(`Слева ${number}`);
            await question.getByLabel('Правый элемент').nth(number - 1).fill(`Справа ${number}`);
          }
        } else if (index === 4) {
          await question.getByLabel('Элемент', { exact: true }).first().fill('Первый шаг');
          await question.getByLabel('Элемент', { exact: true }).last().fill('Второй шаг');
        } else {
          await question.getByLabel(/Допустимые ответы/).fill(index === 5 ? 'Алматы' : 'Café\nКафе');
          if (index === 6) await question.getByLabel('Учитывать регистр').check();
        }
      }

      await page.getByRole('button', { name: 'Прохождение', exact: true }).click();
      await fillQuiz(page);
      expect(await db.assessmentAttempt.count({ where: { assessmentId: id } })).toBe(0);
      await page.getByRole('button', { name: 'Опубликовать', exact: true }).click();
      await expect(page.getByText('Опубликован', { exact: true })).toBeVisible();

      const learner = await login('learner');
      try {
        await json(request.post(`${endpoint}/standalone/assignments`, {
          headers: author.headers, data: { target: 'user', targetId: learner.actor.id, dueAt: new Date(Date.now() + 86_400_000).toISOString() },
        }));
        let takingPage = await learner.context.newPage();
        await takingPage.setViewportSize({ width: 360, height: 900 });
        await takingPage.goto(`/learn/assessments/${id}/take`);
        const savePattern = '**/attempts/answer';
        await takingPage.route(savePattern, (route) => route.abort('internetdisconnected'), { times: 1 });
        await takingPage.getByRole('radio', { name: 'Ответ 1' }).check();
        await expect(takingPage.getByText(/Сохранение прервано/)).toBeVisible();
        const saved = takingPage.waitForResponse((response) => response.url().endsWith('/attempts/answer') && response.ok());
        await takingPage.getByRole('button', { name: 'Повторить', exact: true }).click();
        await saved;
        expect(await takingPage.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
        await takingPage.close();
        takingPage = await learner.context.newPage();
        await takingPage.goto(`/learn/assessments/${id}/take`);
        await takingPage.getByRole('button', { name: /^Вопрос 1 ·/ }).click();
        await expect(takingPage.getByRole('radio', { name: 'Ответ 1' })).toBeChecked();
        await fillQuiz(takingPage, true);
        const recorded = await db.assessmentAttempt.findFirstOrThrow({
          where: { assessmentId: id, userId: learner.actor.id }, include: { answers: true },
        });
        expect(recorded.answers).toHaveLength(7);
        expect(recorded.answers.every((answer) => answer.isCorrect)).toBe(true);
        expect(recorded.answers.filter((answer) => answer.response !== null)).toHaveLength(5);
        const manual = await json<{ id: string }>(request.post('/api/v1/assessments', {
          headers: author.headers, data: { organizationId, title: 'Ручная проверка', slug: 'manual-review', passingScore: 50 },
        }));
        await page.goto(`/admin/assessments/${manual.id}/edit`);
        await page.getByText('+ Новый вопрос', { exact: true }).click();
        await page.getByRole('menuitem', { name: /^Короткий ответ/ }).click();
        const manualQuestion = questions.first();
        await manualQuestion.getByRole('textbox', { name: 'Текст вопроса' }).fill('Объясните решение');
        await manualQuestion.getByText(/^Дополнительно/).click();
        await manualQuestion.getByLabel('Баллы', { exact: true }).fill('4');
        await manualQuestion.getByRole('checkbox', { name: 'Проверяет человек' }).check();
        await page.getByRole('button', { name: 'Опубликовать', exact: true }).click();
        await expect(page.getByText('Опубликован', { exact: true })).toBeVisible();
        await json(request.post(`/api/v1/assessments/${manual.id}/standalone/assignments`, {
          headers: author.headers, data: { target: 'user', targetId: learner.actor.id, dueAt: new Date(Date.now() + 86_400_000).toISOString() },
        }));
        await takingPage.goto(`/learn/assessments/${manual.id}/take`);
        await takingPage.getByRole('textbox', { name: 'Короткий ответ' }).fill('Моё объяснение');
        await takingPage.getByRole('button', { name: 'Отправить ответы', exact: true }).click();
        await expect(takingPage.getByText('Ожидает проверки', { exact: true })).toBeVisible();
        await takingPage.getByRole('link', { name: 'Разбор ответов' }).click();
        const pending = await db.assessmentAttempt.findFirstOrThrow({ where: { assessmentId: manual.id }, include: { answers: true } });
        expect(pending).toMatchObject({ status: 'pending_review', passed: false });
        expect((await request.post(`/api/v1/assessment-reviews/${pending.answers[0]!.id}`, {
          headers: learner.headers, data: { score: 4, comment: '' },
        })).status()).toBe(404);

        // Stage 27.11 (S-44): the waiting work is also on the unified screen, with the learner's answer.
        await page.goto('/admin/reviews');
        await expect(page.getByText('Моё объяснение', { exact: true })).toBeVisible();
        await expect(page.getByRole('button', { name: 'Проверить' }).first()).toBeEnabled();

        // Stage 27.11: send the answer back for rework; the learner sees the comment and answers again.
        await page.getByRole('button', { name: 'Проверить' }).first().click();
        const returnDialog = page.locator('dialog[open]');
        await returnDialog.getByRole('button', { name: 'Вернуть на доработку' }).click();
        await expect(returnDialog.getByText(/напишите в комментарии/)).toBeVisible();
        await returnDialog.getByRole('textbox', { name: 'Комментарий ученику' }).fill('Опишите шаги подробнее');
        await returnDialog.getByRole('button', { name: 'Вернуть на доработку' }).click();
        await expect(page.getByText(/Ответ возвращён/)).toBeVisible();
        expect(await db.notification.count({ where: { userId: learner.actor.id, type: 'assessment_returned' } })).toBe(1);
        await takingPage.goto(`/learn/assessments/${manual.id}/take`);
        await expect(takingPage.getByText('Опишите шаги подробнее', { exact: true })).toBeVisible();
        await expect(takingPage.getByRole('textbox', { name: 'Короткий ответ' })).toHaveValue('Моё объяснение');
        await takingPage.getByRole('textbox', { name: 'Короткий ответ' }).fill('Моё объяснение, шаг за шагом');
        await takingPage.getByRole('button', { name: 'Отправить ответы', exact: true }).click();
        await expect(takingPage.getByText('Ожидает проверки', { exact: true })).toBeVisible();
        await takingPage.getByRole('link', { name: 'Разбор ответов' }).click();
        expect(await db.assessmentAttempt.count({ where: { assessmentId: manual.id, userId: learner.actor.id } })).toBe(1);

        await page.goto('/learn/assessment-reviews');
        await page.getByRole('link', { name: /Ручная проверка.*Объясните решение/ }).click();
        await expect(page.getByText('Моё объяснение, шаг за шагом', { exact: true })).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
        await page.setViewportSize({ width: 1440, height: 900 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1440);
        await page.setViewportSize({ width: 375, height: 900 });
        const reviewScan = await new AxeBuilder({ page }).include('main')
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
        expect(reviewScan.violations.map(({ id }) => id)).toEqual([]);
        // The old form is only opened and scanned above; the score is given in the window of the unified screen.
        await page.goto('/admin/reviews');
        await page.getByRole('button', { name: 'Проверить' }).first().click();
        const reviewDialog = page.locator('dialog[open]');
        await reviewDialog.getByRole('spinbutton', { name: /Оценка, баллов/ }).fill('3');
        await reviewDialog.getByRole('textbox', { name: 'Комментарий ученику' }).fill('Хорошее объяснение');
        await reviewDialog.getByRole('button', { name: 'Сохранить оценку' }).click();
        await expect(page.getByText('Оценка сохранена, ученик её увидит.')).toBeVisible();
        await page.getByRole('tab', { name: /^Проверено/ }).click();
        await expect(page.getByText('Оценка: 3 из 4')).toBeVisible();
        await expect(page.getByText(/Хорошее объяснение/)).toBeVisible();
        await takingPage.reload();
        await expect(takingPage.locator('.learner-quiz__result-score')).toContainText('75%');
        await expect(takingPage.getByText('Хорошее объяснение', { exact: true })).toBeVisible();
        expect(await db.notification.count({ where: { userId: learner.actor.id, link: `/learn/attempts/${pending.id}` } })).toBe(1);
        const timed = await db.assessment.create({ data: {
          organizationId, title: 'Тест с таймером', slug: 'timed-532', status: 'published', timeLimitMinutes: 1,
          questions: { create: { organizationId, type: 'short_answer', title: 'Введите ответ',
            definition: { type: 'short_answer', acceptedAnswers: ['ответ'], whitespace: 'trim', caseSensitive: false } } },
          standaloneAssignments: { create: { organizationId, userId: learner.actor.id, dueAt: new Date(Date.now() + 86_400_000) } },
        } });
        await takingPage.goto(`/learn/assessments/${timed.id}/take`);
        await expect(takingPage.getByRole('timer')).toBeVisible();
        const active = await db.assessmentAttempt.findFirstOrThrow({ where: { assessmentId: timed.id, userId: learner.actor.id } });
        await db.assessmentAttempt.update({ where: { id: active.id }, data: { startedAt: new Date(Date.now() - 55_000) } });
        await takingPage.reload();
        await expect(takingPage.getByText(/Время вышло\. Попытка завершена/)).toBeVisible({ timeout: 10_000 });
        expect(await db.assessmentAttempt.count({ where: { assessmentId: timed.id, userId: learner.actor.id } })).toBe(1);
        expect(await db.assessmentAttempt.findUnique({ where: { id: active.id } })).toMatchObject({ status: 'completed', passed: false });

      } finally {
        await learner.context.close();
      }
    } finally {
      await author.context.close();
    }
  } finally {
    await db.assessmentAttemptAnswer.deleteMany({ where: { organizationId } });
    await db.assessmentAttempt.deleteMany({ where: { organizationId } });
    await db.notification.deleteMany({ where: { organizationId } });
    await db.user.deleteMany({ where: { organizationId } });
    await db.organization.delete({ where: { id: organizationId } });
    await db.$disconnect();
  }
});
