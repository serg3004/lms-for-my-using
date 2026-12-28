import { AxeBuilder } from '@axe-core/playwright';
import { expect, request as playwrightRequest, test } from '@playwright/test';

const API = 'http://127.0.0.1:3000/api/v1';
const organizationId = 'demo-company';

/** A published test in the game mode with four questions. */
async function gameTest(stamp: number) {
  const api = await playwrightRequest.newContext();
  let login = await api.post(`${API}/auth/login`, { data: { organizationId, email: 'admin@demo.com', password: 'Demo1234!' } });
  for (let attempt = 0; attempt < 5 && login.status() === 429; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 15_000));
    login = await api.post(`${API}/auth/login`, { data: { organizationId, email: 'admin@demo.com', password: 'Demo1234!' } });
  }
  const session = ((await login.json()).data ?? await login.json()) as { accessToken: string; user: { organizationId: string } };
  const headers = { Authorization: `Bearer ${session.accessToken}` };
  const owner = session.user.organizationId;
  const send = async (method: 'post' | 'patch', path: string, data: object) => {
    const response = await api[method](`${API}${path}`, { headers, data });
    expect(response.ok(), await response.text()).toBeTruthy();
    const body = await response.json();
    return (body.data ?? body) as { id: string };
  };
  const { id } = await send('post', '/assessments', { organizationId: owner, title: `E2E игра ${stamp}`, slug: `e2e-game-${stamp}`, policy: { gameMode: true, incorrectAnswer: 'immediate', oneQuestion: true } });
  for (let number = 1; number <= 4; number += 1) {
    const question = await send('post', `/assessments/${id}/questions`, { organizationId: owner, title: `Вопрос ${number}` });
    await send('post', `/questions/${question.id}/options`, { organizationId: owner, text: 'Верно', isCorrect: true });
    await send('post', `/questions/${question.id}/options`, { organizationId: owner, text: 'Неверно', isCorrect: false });
  }
  await send('patch', `/assessments/${id}/status`, { status: 'published' });
  const users = await api.get(`${API}/users?search=learner@demo.com`, { headers });
  const list = ((await users.json()).data ?? await users.json()) as { items: { id: string; email: string }[] };
  const learner = list.items.find((user) => user.email === 'learner@demo.com')!;
  await send('post', `/assessments/${id}/standalone/assignments`, { target: 'user', targetId: learner.id, dueAt: new Date(Date.now() + 86_400_000).toISOString() });
  await api.dispose();
  return id;
}

/** Stage 28.11, part 1б: three lives; the third mistake ends the test with what was answered. */
test('a test in the game mode ends after the third mistake', async ({ page }) => {
  test.setTimeout(150_000);
  const id = await gameTest(Date.now());
  page.setDefaultTimeout(20_000);
  await page.goto('/login');
  await page.locator('input[name="organizationId"]').fill(organizationId);
  await page.locator('input[name="email"]').fill('learner@demo.com');
  await page.locator('input[name="password"]').fill('Demo1234!');
  await page.locator('button[type="submit"]').click();
  await expect(page).not.toHaveURL(/\/login/);

  await page.goto(`/learn/assessments/${id}/take`);
  const answer = async (name: string) => {
    await page.getByRole('radio', { name, exact: true }).check();
    await page.getByRole('button', { name: 'Подтвердить ответ' }).click();
  };
  const lives = (count: number) => expect(page.getByRole('img', { name: `Жизней: ${count}` })).toBeVisible();

  await lives(3);
  await answer('Неверно');
  await lives(2);
  await page.getByRole('button', { name: 'Следующий вопрос →' }).click();
  await answer('Неверно');
  // A reload brings the lost lives back from the server.
  await page.reload();
  await lives(1);
  await answer('Неверно');
  await lives(0);
  await expect(page.getByText('Жизни закончились. Завершите тест.')).toBeVisible();
  const scan = await new AxeBuilder({ page }).include('.quiz-game').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(scan.violations.map(({ id }) => id)).toEqual([]);
  await page.screenshot({ path: 'test-results/game.png' });
  await page.getByRole('button', { name: 'Отправить ответы' }).click();
  await expect(page.locator('.learner-quiz__result-banner')).toBeVisible();
});
