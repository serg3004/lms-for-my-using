import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const root = new URL('..', import.meta.url).pathname;

function sourceFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return path.endsWith('.ts') && !path.endsWith('.spec.ts') ? [path] : [];
  });
}

const codeMetrics = new Set(
  sourceFiles(join(root, 'apps/api/src')).flatMap((file) =>
    [...readFileSync(file, 'utf8').matchAll(/name:\s*'(lms_[a-z0-9_]+)'/gu)].map((match) => match[1]),
  ),
);

const doc = readFileSync(join(root, 'docs/runbooks/OBSERVABILITY.md'), 'utf8');
const table = doc.slice(doc.indexOf('### Metric table'), doc.indexOf('### Sign-in protection'));
const docMetrics = new Set([...table.matchAll(/^\|[^|]+\|\s*`(lms_[a-z0-9_]+)`\s*\|/gmu)].map((match) => match[1]));

test('every metric in the code has a row in OBSERVABILITY.md', () => {
  assert.ok(codeMetrics.size > 20);
  assert.deepEqual([...codeMetrics].filter((name) => !docMetrics.has(name)).sort(), []);
});

test('every metric in OBSERVABILITY.md exists in the code', () => {
  assert.deepEqual([...docMetrics].filter((name) => !codeMetrics.has(name)).sort(), []);
});

test('areas without a metric are listed as explicit exceptions with a reason', () => {
  const exceptions = table.slice(table.indexOf('Areas without a metric'));
  for (const area of ['Longread search', 'Notifications inside the app', 'Migrations']) {
    assert.match(exceptions, new RegExp(`\\| ${area} \\| .{20,}`, 'u'));
  }
});

test('SLO_ALERTS.md thresholds and the alert rules name the same PR 604 metrics', () => {
  const slo = readFileSync(join(root, 'docs/runbooks/SLO_ALERTS.md'), 'utf8');
  const rules = readFileSync(join(root, 'infra/monitoring/prometheus/slo.rules.yml'), 'utf8');
  for (const alert of ['LmsOutboxBacklog', 'LmsOutboxDeadEvents', 'LmsMessageDeliveryFailing', 'LmsLongreadErrors', 'LmsAssessmentCompletionErrors', 'LmsReportSlow']) {
    assert.match(slo, new RegExp(alert, 'u'), `${alert} is missing from SLO_ALERTS.md`);
    assert.match(rules, new RegExp(`alert: ${alert}`, 'u'), `${alert} is missing from slo.rules.yml`);
  }
  for (const name of rules.match(/lms_[a-z0-9_]+/gu) ?? []) {
    const base = name.replace(/_(bucket|sum|count)$/u, '');
    if (name.startsWith('lms:')) continue;
    assert.ok(codeMetrics.has(base) || codeMetrics.has(name), `${name} in slo.rules.yml is not defined in the code`);
  }
});

test('INCIDENT_RESPONSE.md has the four PR 604 scenarios', () => {
  const incident = readFileSync(join(root, 'docs/runbooks/INCIDENT_RESPONSE.md'), 'utf8');
  for (const title of ['Longread does not open', 'Messages are not sent', 'Queue keeps growing', 'Report is not built']) {
    assert.match(incident, new RegExp(`### ${title}`, 'u'));
  }
});
