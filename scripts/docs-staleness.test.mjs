import assert from 'node:assert/strict';
import test from 'node:test';

import { staleDocuments } from './docs-staleness.mjs';

const config = { mappings: [{ id: 'api', sourceGlobs: ['apps/api/src/**/*.controller.ts'], manualTargets: ['docs/contracts/api/core.md', 'docs/contracts/api/reports.md'] }] };
const tracked = ['apps/api/src/a.controller.ts', 'apps/api/src/b.controller.ts', 'docs/contracts/api/core.md'];
const days = (n) => n * 86400;

test('reports an area whose documents are older than its newest code', () => {
  const times = { 'apps/api/src/a.controller.ts': days(30), 'apps/api/src/b.controller.ts': days(10), 'docs/contracts/api/core.md': days(5), 'docs/contracts/api/reports.md': days(8) };
  assert.deepEqual(staleDocuments(config, tracked, (path) => times[path]), [{ mapping: 'api', source: 'apps/api/src/a.controller.ts', days: 22 }]);
});

test('one fresh document of the area is enough', () => {
  const times = { 'apps/api/src/a.controller.ts': days(30), 'apps/api/src/b.controller.ts': days(10), 'docs/contracts/api/core.md': days(31), 'docs/contracts/api/reports.md': days(1) };
  assert.deepEqual(staleDocuments(config, tracked, (path) => times[path]), []);
});
