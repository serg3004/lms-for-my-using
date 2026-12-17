import type { Page } from '@playwright/test';

import { expect } from './isolated-test.js';

// The demo administrator may sign in 5 times a minute, and several specs of one shard share the account:
// when the limit answers, wait a little and sign in again instead of failing the spec.
export async function loginAsDemoAdmin(page: Page) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    await page.goto('/login');
    await page.locator('input[name="organizationId"]').fill('demo-company');
    await page.locator('input[name="email"]').fill('admin@demo.com');
    await page.locator('input[name="password"]').fill('Demo1234!');
    await page.locator('button[type="submit"]').click();
    try {
      await expect(page).toHaveURL(/\/admin$/, { timeout: 10_000 });
      return;
    } catch (error) {
      if (attempt === 4) throw error;
      await page.waitForTimeout(15_000);
    }
  }
}
