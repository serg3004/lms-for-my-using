import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect } from '@playwright/test';

export type Result = { gaps: string[]; total?: number; distance?: number };
type Baseline = { results: Record<string, Result> };

const dir = fileURLToPath(new URL('../', import.meta.url));
const resultsDir = `${dir}.results/`;
const known = (JSON.parse(readFileSync(`${dir}data/known-gaps.json`, 'utf8')) as Baseline).results;
/** How much worse the picture may get before the run fails (the reference picture is compared as a coarse grid, fonts differ a little between machines). */
const distanceSlack = 0.06;

/** The picture distance written in the list for a check (a check without one counts as the worst). */
export const knownDistance = (key: string) => known[key]?.distance ?? 1;

/**
 * The run writes what it found next to the tests (`.results/`) and compares it with the committed list of gaps.
 * A new gap fails the run, and so does a gap that is gone but still listed: the list must go down together with the work.
 */
export function settle(key: string, actual: Result) {
  mkdirSync(resultsDir, { recursive: true });
  writeFileSync(`${resultsDir}${key.replace(/[^\p{L}\p{N}.-]+/gu, '_')}.json`, JSON.stringify({ key, ...actual }));
  if (process.env.PARITY_UPDATE) return;
  const before = known[key];
  expect.soft(before, `${key}: нет в known-gaps.json (запустите pnpm test:parity:update)`).toBeDefined();
  const added = actual.gaps.filter((gap) => !before!.gaps.includes(gap));
  const fixed = before!.gaps.filter((gap) => !actual.gaps.includes(gap));
  const worse = actual.distance !== undefined && before!.distance !== undefined && actual.distance > before!.distance + distanceSlack;
  const message = [
    added.length ? `новые расхождения:\n  ${added.join('\n  ')}` : '',
    fixed.length ? `исправлено, уберите из known-gaps.json (pnpm test:parity:update):\n  ${fixed.join('\n  ')}` : '',
    worse ? `картинка стала хуже: ${before!.distance} -> ${actual.distance}` : '',
  ].filter(Boolean).join('\n');
  expect.soft(message, key).toBe('');
}
