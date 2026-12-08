import assert from 'node:assert/strict';
import test from 'node:test';
import { activeExceptions, blockingAdvisories, vulnerabilityCounts } from './check-dependency-audit.mjs';
import { applyExceptions } from './code-hygiene-exception-policy.mjs';
import { scanEntries } from './generate-code-hygiene-report.mjs';

test('code hygiene separates informational and blocking findings', () => {
  const findings = scanEntries([{ path: 'sample.ts', content: '// TODO\nconst value: any = eval(input);' }]);
  assert.deepEqual(
    findings.map(({ pattern, severity, line }) => ({ pattern, severity, line })),
    [
      { pattern: 'work-marker', severity: 'informational', line: 1 },
      { pattern: 'explicit-any', severity: 'informational', line: 2 },
      { pattern: 'dynamic-code-execution', severity: 'blocking', line: 2 },
    ],
  );
});

test('unsafe examples in test files are informational', () => {
  const findings = scanEntries([
    { path: 'example.test.mjs', content: 'eval(input);' },
    { path: 'tests/example.mjs', content: 'eval(input);' },
  ]);
  assert.deepEqual(findings.map(({ severity }) => severity), ['informational', 'informational']);
});

const cases = [
  {
    pattern: 'unsafe-raw-sql',
    path: 'apps/api/src/example.spec.ts',
    invalid: 'prisma["$queryRawUnsafe"](statement);',
    valid: 'prisma.$queryRaw`SELECT id FROM users WHERE id = ${userId}`;',
  },
  {
    pattern: 'html-sanitization-bypass',
    path: 'apps/web/src/example.tsx',
    invalid: 'element.insertAdjacentHTML("beforeend", input);',
    valid: 'const labels = descriptionRuns(input).map((run) => <span>{run.text}</span>);',
  },
  {
    pattern: 'unchecked-server-url',
    path: 'apps/api/src/example.ts',
    invalid: 'globalThis["fetch"](input);',
    valid: 'await fetchLinkPreview(input); await fetch("https://example.com/status");',
  },
];

for (const { pattern, path, invalid, valid } of cases) {
  test(pattern, () => {
    const findings = scanEntries([{ path, content: `\n${invalid}\n${valid}` }]);
    assert.equal(findings.length, 1);
    const [finding] = findings;
    assert.equal(finding.severity, 'blocking');
    assert.equal(finding.pattern, pattern);
    assert.equal(finding.path, path);
    assert.equal(finding.line, 2);
    assert.deepEqual(Object.keys(finding.remediation), ['RU', 'EN', 'KK', 'ZH']);
    assert.deepEqual(scanEntries([{ path, content: valid }]), []);
  });
}

test('dangerous constructions behind aliases and multiline syntax', () => {
  const findings = scanEntries([
    { path: 'apps/api/src/example.ts', content: `
      import { request as send } from 'node:https';
      import { Prisma as Database } from '@prisma/client';
      import type { IncomingMessage } from 'node:http';
      send(input);
      const { fetch: download } = globalThis;
      const query = Database.raw(input);
      const { $executeRawUnsafe: execute } = tx;
    ` },
    { path: 'apps/web/src/example.tsx', content: `
      const iframe = <iframe srcDoc={markup} />;
      document.writeln(markup);
      element['outerHTML'] = markup;
      element.setHTML(markup);
    ` },
  ]);
  assert.deepEqual(findings.map(({ pattern, line }) => [pattern, line]), [
    ['unchecked-server-url', 5], ['unchecked-server-url', 6], ['unsafe-raw-sql', 7], ['unsafe-raw-sql', 8],
    ['html-sanitization-bypass', 2], ['html-sanitization-bypass', 3], ['html-sanitization-bypass', 4],
  ]);
});

test('server URL rules leave browser and test client calls allowed', () => {
  assert.deepEqual(scanEntries([
    { path: 'apps/web/src/example.ts', content: 'fetch(url);' },
    { path: 'apps/api/src/example.spec.ts', content: 'fetch(url);' },
    { path: 'apps/api/src/example.ts', content: 'function run(fetch: () => void) { fetch(); }' },
  ]), []);
  assert.equal(scanEntries([{ path: 'apps/api/src/example.ts', content: 'import client from "axios"; client.get(url);' }])[0].pattern,
    'unchecked-server-url');
});

test('the exception inventory can only shrink and each expression may be matched once', () => {
  const { path, invalid, pattern } = cases[0];
  const findings = scanEntries([{ path, content: `${invalid}\n${invalid}` }]);
  const entry = {
    path, pattern, fingerprints: [findings[0].fingerprint], reviewOn: '2027-03-08',
    reason: { RU: 'Проверка', EN: 'Check', KK: 'Тексеру', ZH: '检查' },
  };
  const policy = { version: 1, entries: [entry] };
  const empty = { version: 1, entries: [] };
  const today = '2026-12-08';
  const checked = applyExceptions(findings, policy, { base: policy, today });
  assert.deepEqual(checked.issues, []);
  assert.deepEqual(checked.findings.map(({ severity }) => severity), ['informational', 'blocking']);
  assert.equal(applyExceptions(findings, policy, { base: empty, today }).issues[0].code, 'grown');
  const later = { version: 1, entries: [{ ...entry, reviewOn: '2027-03-09' }] };
  assert.equal(applyExceptions(findings, later, { base: policy, today }).issues[0].code, 'grown');
  assert.equal(applyExceptions(findings, policy, { today: '2027-03-09' }).findings[0].severity, 'blocking');
  assert.equal(applyExceptions([], policy, { today }).issues[0].code, 'stale');
  assert.deepEqual(applyExceptions([], empty, { base: policy, today }).issues, []);
});

test('dependency audit normalizes missing severity counts', () => {
  assert.deepEqual(vulnerabilityCounts({ metadata: { vulnerabilities: { high: 2 } } }), {
    info: 0, low: 0, moderate: 0, high: 2, critical: 0,
  });
});

test('dependency audit rejects a malformed report', () => {
  assert.throws(() => vulnerabilityCounts({}), /no vulnerability summary/);
});

const advisory = (module_name, severity, patched_versions, extra = {}) => ({
  module_name, severity, patched_versions, vulnerable_versions: '<9.9.9', github_advisory_id: `GHSA-${module_name}`, cves: [], ...extra,
});
const report = {
  advisories: {
    1: advisory('fixable', 'critical', '>=9.9.9'),
    2: advisory('unfixable', 'high', '<0.0.0'),
    3: advisory('minor', 'moderate', '>=9.9.9'),
  },
};

test('active exceptions cover blocking advisories by GHSA id or CVE until they expire', () => {
  const policy = { version: 1, exceptions: [{ id: 'GHSA-unfixable', owner: 'o', reason: 'r', expires: '2030-01-01' }] };
  assert.deepEqual(blockingAdvisories(report, activeExceptions(policy, '2029-12-31')).map((a) => a.module_name), ['fixable']);
  assert.deepEqual(blockingAdvisories(report, activeExceptions(policy, '2030-01-02')).map((a) => a.module_name), ['fixable', 'unfixable']);
  const byCve = { advisories: { 1: advisory('x', 'high', '<0.0.0', { cves: ['CVE-1'] }) } };
  assert.equal(blockingAdvisories(byCve, new Set(['CVE-1'])).length, 0);
});

test('exception policy rejects malformed entries', () => {
  assert.throws(() => activeExceptions({ version: 1, exceptions: [{ id: 'x' }] }), /owner/);
});
