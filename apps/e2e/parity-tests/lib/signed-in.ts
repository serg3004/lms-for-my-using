import { test as base, type Browser, type BrowserContext } from '@playwright/test';
import { people } from './people.js';
import type { Role } from './reference.js';

// Every worker signs in itself and renews the session before the access token (15 minutes) runs out. The clock of a page is fixed in the past, so the app
// never renews the token on its own, and a session shared by all workers cannot be renewed by them either (the refresh token is single-use).
const lifetimeMs = 8 * 60_000;
type StorageState = Awaited<ReturnType<BrowserContext['storageState']>>;
const sessions = new Map<Role, { state: StorageState; at: number }>();

export async function stateFor(browser: Browser, role: Role): Promise<StorageState> {
  const known = sessions.get(role);
  if (known && Date.now() - known.at < lifetimeMs) return known.state;
  const context = await browser.newContext({ baseURL: 'http://127.0.0.1:5173', locale: 'ru-RU' });
  const page = await context.newPage();
  await page.goto('/login');
  await page.locator('input[name="organizationId"]').fill('learnspace-demo');
  await page.locator('input[name="email"]').fill(people[role]);
  await page.locator('input[name="password"]').fill('Demo1234!');
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 30_000 });
  const state = await context.storageState();
  await context.close();
  sessions.set(role, { state, at: Date.now() });

  return state;
}

/** `test.use({ as: 'manager' })` opens the page as the demo user of that role. */
export const test = base.extend<{ as: Role }>({
  as: ['admin', { option: true }],
  context: async ({ browser, as, viewport, baseURL }, use) => {
    const context = await browser.newContext({ storageState: await stateFor(browser, as), viewport, baseURL, locale: 'ru-RU', colorScheme: 'light' });
    await use(context);
    await context.close();
  },
});
