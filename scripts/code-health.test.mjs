import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { RULES, buildBaseline, findViolations, listFiles, measureSource, summarise } from './code-health.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const ts = createRequire(join(root, 'apps', 'web', 'package.json'))('typescript');
const measure = (text, name = 'sample.ts') => measureSource(ts, name, text);

test('counts the length of a file and the length of its longest function', () => {
  const body = Array.from({ length: 70 }, (_, index) => `  total += ${index};`).join('\n');
  const result = measure(`export function big() {\n  let total = 0;\n${body}\n  return total;\n}\nexport const small = () => 1;\n`);
  assert.equal(result.fnLines, 74);
  assert.equal(result.lines, 75);
});

test('counts branches, parameters and nesting of one function without counting inner functions twice', () => {
  const result = measure(`
    export function work(a: number, b: number, c: number, d: number, e: number, f: number) {
      if (a) { for (const x of [1]) { while (b) { if (x && c || d) { return e ?? f; } } } }
      const inner = () => { if (a) return 1; if (b) return 2; return 3; };
      return a ? inner() : 0;
    }
  `);
  assert.equal(result.params, 6);
  assert.equal(result.nesting, 4);
  // if, for, while, if, &&, ||, ??, ?: and the function itself = 9
  assert.equal(result.complexity, 9);
});

test('an "else if" chain does not count as deeper nesting', () => {
  const result = measure('export function pick(a: number) { if (a === 1) return 1; else if (a === 2) return 2; else if (a === 3) return 3; return 0; }');
  assert.equal(result.nesting, 1);
});

test('reads tsx and mjs files', () => {
  assert.equal(measure('export const View = () => <div>{1 ? <b /> : null}</div>;', 'view.tsx').complexity, 2);
  assert.equal(measure('export function run() { return 1; }\n', 'run.mjs').fnLines, 1);
});

test('a new file must keep to the rules, an old one may not grow past its recorded size', () => {
  const measured = {
    'new-file.ts': { lines: 301, fnLines: 10, complexity: 1, params: 0, nesting: 0 },
    'old-file.ts': { lines: 1200, fnLines: 200, complexity: 40, params: 3, nesting: 2 },
    'fine.ts': { lines: 10, fnLines: 5, complexity: 1, params: 0, nesting: 0 },
  };
  const baseline = { 'old-file.ts': { lines: 1200, fnLines: 190 } };
  const problems = findViolations(measured, baseline).map((problem) => `${problem.file}:${problem.metric}`).sort();
  assert.deepEqual(problems, ['new-file.ts:lines', 'old-file.ts:complexity', 'old-file.ts:fnLines']);
});

test('shrinking an old file is allowed and --update only tightens, never adds or loosens', () => {
  const measured = {
    'old.ts': { lines: 900, fnLines: 50, complexity: 10, params: 0, nesting: 0 },
    'new.ts': { lines: 400, fnLines: 10, complexity: 1, params: 0, nesting: 0 },
  };
  const previous = { 'old.ts': { lines: 1000, fnLines: 120 }, 'gone.ts': { lines: 500 } };
  assert.deepEqual(findViolations(measured, { 'old.ts': previous['old.ts'] }).map((problem) => problem.file), ['new.ts']);
  assert.deepEqual(buildBaseline(measured, previous), { 'old.ts': { lines: 900 } });
  assert.deepEqual(buildBaseline(measured), { 'old.ts': { lines: 900 }, 'new.ts': { lines: 400 } });
});

test('summary counts the files that break each rule', () => {
  const sum = summarise({ 'a.ts': { lines: 301, fnLines: 5, complexity: 1, params: 0, nesting: 0 }, 'b.ts': { lines: 5, fnLines: 5, complexity: 1, params: 0, nesting: 0 } }, {});
  assert.equal(sum.brokenFiles, 1);
  assert.equal(sum.byMetric.lines, 1);
  assert.equal(sum.totalLines, 306);
});

test('the measured folders skip tests, translation data and generated code', () => {
  const files = listFiles();
  assert.ok(files.includes('scripts/code-health.mjs'));
  assert.ok(files.every((file) => !/\.(spec|test)\./.test(file) && !file.includes('/i18n/') && !file.endsWith('.d.ts')));
  assert.equal(RULES.lines, 300);
});
