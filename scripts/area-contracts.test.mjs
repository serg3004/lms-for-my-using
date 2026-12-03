import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';

const root = new URL('..', import.meta.url).pathname;
const read = (path) => readFileSync(join(root, path), 'utf8');
const areasDir = 'docs/contracts/areas';
const contractFiles = readdirSync(join(root, areasDir)).filter((name) => name.endsWith('.md') && name !== 'README.md').sort();
const readme = read(`${areasDir}/README.md`);

const modules = readdirSync(join(root, 'apps/api/src/modules'), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();

const roles = ['learner', 'instructor', 'mentor', 'manager', 'admin'];
const policies = new Map(
  [...read('apps/api/src/modules/auth/roles.ts').matchAll(/^\s+(\w+): \[([^\]]*)\],?\s*$/gmu)].map((match) => [
    match[1],
    [...match[2].matchAll(/'(\w+)'/gu)].map((role) => role[1]).sort(),
  ]),
);

test('every module of the API is named once in the area README: in a contract, in another document, or as an exception', () => {
  const named = [...readme.matchAll(/^\| ((?:`[a-z-]+`(?:, )?)+) \|/gmu)].flatMap((match) => [...match[1].matchAll(/`([a-z-]+)`/gu)].map((name) => name[1]));
  for (const name of modules) assert.equal(named.filter((item) => item === name).length, 1, `module ${name} must be named exactly once in ${areasDir}/README.md`);
  for (const name of named) assert.ok(modules.includes(name), `${areasDir}/README.md names ${name}, which is not a module in apps/api/src/modules`);
});

test('the README names every contract file and every exception has a reason', () => {
  for (const file of contractFiles) assert.ok(readme.includes(`(./${file})`), `${file} is not listed in the README`);
  const exceptions = readme.slice(readme.indexOf('## Исключения'));
  for (const name of ['health', 'openapi']) assert.match(exceptions, new RegExp(`\\| \`${name}\` \\| .{30,}`, 'u'));
});

test('a contract is shorter than 150 lines and has the states, errors and rights sections', () => {
  for (const file of contractFiles) {
    const text = read(`${areasDir}/${file}`);
    assert.ok(text.split('\n').length < 150, `${file} has 150 lines or more`);
    for (const heading of ['## Состояния', '## Правила', '## Ошибки', '## Права']) assert.ok(text.includes(`${heading}\n`), `${file} has no "${heading}" section`);
    assert.match(text.slice(text.indexOf('## Ошибки')), /\| Код \| Когда \|/u, `${file}: the errors section has no table`);
  }
});

test('every contract names the modules it covers and they exist', () => {
  for (const file of contractFiles) {
    const text = read(`${areasDir}/${file}`);
    const line = text.split('\n').find((item) => /^\*\*Модул[иь]:\*\*/u.test(item));
    assert.ok(line, `${file} does not list its modules`);
    const named = [...line.matchAll(/`([a-z-]+)`/gu)].map((match) => match[1]);
    assert.ok(named.length > 0, `${file}: no module names`);
    for (const name of named) assert.ok(modules.includes(name), `${file}: ${name} is not a module`);
    const inReadme = readme.split('\n').find((item) => item.includes(`(./${file})`));
    for (const name of named) assert.ok(inReadme?.includes(`\`${name}\``), `${file}: module ${name} is not on the README row of this contract`);
  }
});

test('policies named in a contract exist and the roles beside them match roles.ts', () => {
  assert.ok(policies.size > 50, 'roles.ts policies were not read');
  let checked = 0;
  for (const file of contractFiles) {
    const rights = read(`${areasDir}/${file}`).split('## Права')[1]?.split('\n## ')[0] ?? '';
    for (const row of rights.split('\n').filter((line) => line.startsWith('| `'))) {
      const [, left, right] = row.split('|').map((cell) => cell.trim());
      const listed = right.split(',').map((role) => role.trim());
      if (!listed.every((role) => roles.includes(role))) continue;
      const names = [...left.replace(/\([^)]*\)/gu, '').matchAll(/`([a-z][A-Za-z]+)`/gu)].map((match) => match[1]);
      assert.ok(names.length > 0, `${file}: no policy in row ${row}`);
      for (const name of names) {
        assert.ok(policies.has(name), `${file}: policy ${name} is not in roles.ts`);
        assert.deepEqual(policies.get(name), [...listed].sort(), `${file}: roles of ${name} differ from roles.ts`);
        checked += 1;
      }
    }
  }
  assert.ok(checked > 40, `only ${checked} policies were compared`);
});

test('a contract does not copy lines of the API contracts it links to', () => {
  const apiLines = new Set(
    [...readdirSync(join(root, 'docs/contracts/api')).map((name) => `docs/contracts/api/${name}`), 'docs/contracts/API_CONTRACTS.md'].flatMap((path) => read(path).split('\n').map((line) => line.trim())),
  );
  for (const file of contractFiles) {
    for (const line of read(`${areasDir}/${file}`).split('\n').map((item) => item.trim())) {
      if (line.length < 80) continue;
      assert.ok(!apiLines.has(line), `${file} repeats a line of the API contracts: ${line.slice(0, 60)}…`);
    }
  }
});

test('every area of the domain model map links its contract', () => {
  const map = read('docs/contracts/DOMAIN_MODEL_MAP.md');
  const sections = map.split(/^## /mu).slice(1).filter((section) => /^\d+\./u.test(section));
  assert.ok(sections.length >= 12);
  for (const section of sections) {
    const title = section.split('\n')[0];
    const line = section.split('\n').find((item) => item.startsWith('Контракт области:'));
    assert.ok(line, `map area "${title}" has no "Контракт области:" line`);
    const links = [...line.matchAll(/\]\(([^)#]+)/gu)].map((match) => match[1]);
    assert.ok(links.length > 0, `map area "${title}" links nothing`);
    for (const link of links) assert.ok(existsSync(resolve(root, 'docs/contracts', link)), `map area "${title}": ${link} does not exist`);
  }
});
