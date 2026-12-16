import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

// PR 646: the scenarios of the reference (admin-app/SCENARIOS.md) as a registry. A scenario is either covered by an existing
// e2e spec of this folder or waits for the stage 27 PR that rebuilds its screen (admin-app/STAGE27_ORDER.md); a scenario that
// waits is listed, never silently skipped. The list of waiting ones is admin-app/PENDING.md.
const dir = fileURLToPath(new URL('../mockup-reference/admin-app/', import.meta.url));
const testsDir = fileURLToPath(new URL('./', import.meta.url));
type Scenario = { id: string; module: string; title: string; reference: string; coveredBy?: string; full?: boolean; pendingPr?: string };
const registry = JSON.parse(readFileSync(`${dir}scenarios.json`, 'utf8')) as { scenarios: Scenario[] };
const rules = JSON.parse(readFileSync(fileURLToPath(new URL('../mockup-reference/admin-rules.json', import.meta.url)), 'utf8')) as { currentPr: number; rules: { name: string; fromPr: number }[] };
const on = (name: string) => (rules.rules.find((rule) => rule.name === name)?.fromPr ?? 999) <= rules.currentPr;

test('every scenario of SCENARIOS.md is in the registry, covered or waiting for a real PR of STAGE27_ORDER.md', () => {
  test.skip(!on('сценарии: у каждого есть тест или ожидает PR'));
  const written = [...readFileSync(`${dir}SCENARIOS.md`, 'utf8').matchAll(/^\| (S-\d\d) \|/gm)].map((match) => match[1]);
  expect(registry.scenarios.map((scenario) => scenario.id)).toEqual(written);
  const order = readFileSync(`${dir}STAGE27_ORDER.md`, 'utf8');
  for (const scenario of registry.scenarios) {
    expect(scenario.coveredBy || scenario.pendingPr, `${scenario.id} has neither a test nor a PR`).toBeTruthy();
    if (scenario.reference === 'нет в приложении') expect(scenario.pendingPr, `${scenario.id}: the function is missing in the app`).toBeTruthy();
    if (scenario.coveredBy) expect(existsSync(testsDir + scenario.coveredBy), `${scenario.id}: ${scenario.coveredBy}`).toBe(true);
    if (scenario.pendingPr) expect(order, `${scenario.id}: ${scenario.pendingPr}`).toContain(`| 27.${scenario.pendingPr.replace(/^27\./, '')} `);
    if (scenario.full) expect(scenario.pendingPr, `${scenario.id}: covered in full but still waiting`).toBeUndefined();
  }
});

test('PENDING.md lists exactly the scenarios that wait', () => {
  test.skip(!on('сценарии: у каждого есть тест или ожидает PR'));
  const pending = registry.scenarios.filter((scenario) => scenario.pendingPr);
  const listed = readFileSync(`${dir}PENDING.md`, 'utf8');
  for (const scenario of pending) expect(listed, scenario.id).toContain(`| ${scenario.id} |`);
  expect(listed).toContain(`Ждут PR стадии 27: ${pending.length}`);
});

// The demo dataset of the API (apps/api/prisma/mockup-demo-data.json) repeats the data of the reference.
// Same sizes as the live mockup; the data is loaded only by `pnpm --filter @lms/api admin:mockup-seed` with flags.
test('demo dataset for the stand has the same sizes as the data of the reference', async ({ page }) => {
  const demo = JSON.parse(readFileSync(fileURLToPath(new URL('../../api/prisma/mockup-demo-data.json', import.meta.url)), 'utf8')) as Record<string, unknown[]>;
  await page.addInitScript('(() => { let s = 20261215; Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647; })();');
  await page.goto(new URL('../mockup-reference/admin-app/mockup.html', import.meta.url).href);
  await page.waitForFunction(() => typeof (0, eval)('render') === 'function');
  const live = await page.evaluate(() => {
    const d = (0, eval)('D') as Record<string, unknown[]>;
    return { users: d.users.length, courses: d.courses.length, assignments: d.assign.length, results: d.results.length, certificates: d.certs.length, departments: d.deps.length };
  });
  expect({ users: demo.users.length, courses: demo.courses.length, assignments: demo.assignments.length, results: demo.results.length, certificates: demo.certificates.length, departments: demo.departments.length }).toEqual(live);
});
