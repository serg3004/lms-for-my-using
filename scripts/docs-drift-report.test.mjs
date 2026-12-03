import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

import { buildReport, CHECKS } from './docs-drift-report.mjs';

const root = new URL('..', import.meta.url).pathname;

test('a clean month produces a report without drift', () => {
  const report = buildReport({ stale: [], checks: CHECKS.map((check) => ({ ...check, ok: true, details: [] })), date: '2027-01-01' });
  assert.equal(report.drift, false);
  assert.match(report.text, /2027-01-01/u);
  assert.match(report.text, /0 отстающих областей, 0 упавших проверок/u);
});

test('stale areas and failed checks make drift and are named in the report', () => {
  const checks = CHECKS.map((check, index) => ({ ...check, ok: index !== 0, details: index === 0 ? ['`new-module`: нет строки'] : [] }));
  const report = buildReport({ stale: [{ mapping: 'api-surface', source: 'apps/api/src/modules/x/x.controller.ts', days: 12 }], checks });
  assert.equal(report.drift, true);
  assert.match(report.text, /api-surface/u);
  assert.match(report.text, /❌ Паспорт модуля/u);
  assert.match(report.text, /new-module/u);
});

test('every check of the report exists, and the monthly workflow can open an issue', () => {
  for (const check of CHECKS) assert.ok(existsSync(`${root}${check.file}`), `${check.file} does not exist`);
  const workflow = readFileSync(`${root}.github/workflows/docs-drift.yml`, 'utf8');
  assert.match(workflow, /^\s*schedule:/mu);
  assert.match(workflow, /cron: '[^']+'/u);
  assert.match(workflow, /workflow_dispatch:/u);
  assert.match(workflow, /issues: write/u);
  assert.match(workflow, /fetch-depth: 0/u);
});
