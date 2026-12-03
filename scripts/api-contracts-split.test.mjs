import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';

const root = new URL('..', import.meta.url).pathname;
const read = (path) => readFileSync(join(root, path), 'utf8');

/** GitHub's heading anchor: lower case, punctuation dropped, spaces to hyphens. */
export const slug = (heading) => heading.toLowerCase().replace(/[^\p{L}\p{N}_\- ]/gu, '').replaceAll(' ', '-');

const areaFiles = readdirSync(join(root, 'docs/contracts/api')).filter((name) => name.endsWith('.md')).sort();
const index = read('docs/contracts/API_CONTRACTS.md');

const sectionsOf = (text) => [...text.matchAll(/^## (.+)$/gmu)].map((match) => match[1]);

test('every section of an area file has a stub heading in API_CONTRACTS.md, so the old anchor still opens the index', () => {
  const stubs = new Set([...index.matchAll(/^#### (.+)$/gmu)].map((match) => match[1]));
  for (const file of areaFiles) {
    for (const heading of sectionsOf(read(`docs/contracts/api/${file}`))) {
      assert.ok(stubs.has(heading), `${file}: "${heading}" has no stub heading in API_CONTRACTS.md`);
    }
  }
});

test('every stub links to the area file and anchor where the section really is', () => {
  const stubs = [...index.matchAll(/^#### (.+)\n\n\[`api\/([a-z-]+)\.md`\]\(\.\/api\/\2\.md#([^)]+)\)$/gmu)];
  assert.equal(stubs.length, [...index.matchAll(/^#### /gmu)].length, 'a stub has no link line');
  for (const [, heading, area, anchor] of stubs) {
    assert.equal(anchor, slug(heading), `anchor of "${heading}" is not its heading anchor`);
    assert.ok(sectionsOf(read(`docs/contracts/api/${area}.md`)).includes(heading), `"${heading}" is not in api/${area}.md`);
  }
});

test('a section lives in exactly one place', () => {
  const seen = new Map();
  for (const file of areaFiles) {
    for (const heading of sectionsOf(read(`docs/contracts/api/${file}`))) {
      assert.ok(!seen.has(heading), `"${heading}" is in both ${seen.get(heading)} and ${file}`);
      seen.set(heading, file);
    }
  }
});

test('the index names every area file', () => {
  for (const file of areaFiles) assert.ok(index.includes(`(./api/${file})`), `${file} is not listed in API_CONTRACTS.md`);
});

test('the owner manifest knows every area file, so a controller change points at them', () => {
  const ownership = JSON.parse(read('docs/_meta/ownership.json'));
  const targets = new Set(ownership.mappings.flatMap((mapping) => mapping.manualTargets));
  for (const file of areaFiles) assert.ok(targets.has(`docs/contracts/api/${file}`), `ownership.json does not list ${file}`);
  assert.ok(!targets.has('docs/contracts/API_CONTRACTS.md'), 'the index is not a place to describe behaviour');
  for (const file of readdirSync(join(root, 'docs/contracts/areas')).filter((name) => name.endsWith('.md') && name !== 'README.md')) {
    assert.ok(targets.has(`docs/contracts/areas/${file}`), `ownership.json does not list areas/${file}`);
  }
});

test('links inside the split files point at files that exist', () => {
  for (const file of areaFiles) {
    const path = `docs/contracts/api/${file}`;
    for (const [, target] of read(path).matchAll(/\]\(([^)#]+)(?:#[^)]*)?\)/gu)) {
      if (/^(https?:|mailto:)/u.test(target)) continue;
      assert.ok(existsSync(resolve(root, dirname(path), target)), `${path}: broken link ${target}`);
    }
  }
});
