// PR 607: every module of the API has a passport row (map area, contract, glossary term, observability), or an explicit exception.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const root = new URL('..', import.meta.url).pathname;
const read = (path) => readFileSync(join(root, path), 'utf8');
const contracts = 'docs/contracts';
const passport = read(`${contracts}/MODULE_PASSPORT.md`);
const map = read(`${contracts}/DOMAIN_MODEL_MAP.md`);
const glossary = read(`${contracts}/GLOSSARY.md`);
const observability = read('docs/runbooks/OBSERVABILITY.md');
const areaReadme = read(`${contracts}/areas/README.md`);
const modulesDir = 'apps/api/src/modules';
const modules = readdirSync(join(root, modulesDir), { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();

const cells = (line) => line.split(/(?<!\\)\|/u).slice(1, -1).map((cell) => cell.trim());
const section = (heading) => {
  const start = passport.indexOf(heading);
  assert.ok(start >= 0, `MODULE_PASSPORT.md has no section ${heading}`);
  const rest = passport.slice(start + heading.length);
  const end = rest.search(/^## /mu);
  return end < 0 ? rest : rest.slice(0, end);
};
const rowsOf = (text) => text.split('\n').filter((line) => /^\| `[a-z-]+` \|/u.test(line)).map(cells);
const rows = rowsOf(section('## Модули'));
const exceptions = rowsOf(section('## Исключения'));
const rowFor = (name) => rows.find((row) => row[0] === `\`${name}\``);

const mapAreas = new Map(
  [...map.matchAll(/^## (\d+)\. [^\n]*\n([\s\S]*?)(?=^## |$(?![\s\S]))/gmu)].map((match) => [match[1], (match[2].match(/^Контракт области:[^\n]*/mu) ?? [''])[0]]),
);
const glossaryTerms = [...glossary.matchAll(/\*\*([^*]+)\*\*/gu)].map((match) => match[1]);
const metrics = new Set([...observability.matchAll(/^\|[^|]+\|\s*`(lms_[a-z0-9_]+)`\s*\|/gmu)].map((match) => match[1]));
const readmeRow = (name) => areaReadme.split('\n').find((line) => line.startsWith('|') && new RegExp(`\`${name}\``, 'u').test(line.split('|')[1] ?? '')) ?? '';
const hasController = (name) => readdirSync(join(root, modulesDir, name)).some((file) => file.endsWith('.controller.ts') && !file.endsWith('.spec.ts'));

test('every module has exactly one passport row or one exception, and nothing else is listed', () => {
  const named = [...rows, ...exceptions].map((row) => row[0].replaceAll('`', ''));
  for (const name of modules) assert.equal(named.filter((item) => item === name).length, 1, `module ${name} must have exactly one row in ${contracts}/MODULE_PASSPORT.md (or an exception with a reason)`);
  for (const name of named) assert.ok(modules.includes(name), `MODULE_PASSPORT.md names ${name}, which is not a directory in ${modulesDir}`);
});

test('exceptions are explicit: only health and openapi, each with a reason', () => {
  assert.deepEqual(exceptions.map((row) => row[0].replaceAll('`', '')).sort(), ['health', 'openapi']);
  for (const row of exceptions) assert.ok((row[1] ?? '').length >= 40, `exception ${row[0]} needs a reason`);
});

test('the area of a module exists in the domain model map, or is an explicit "нет: reason"', () => {
  for (const row of rows) {
    const area = row[1];
    if (/^\d+$/u.test(area)) assert.ok(mapAreas.has(area), `${row[0]}: area ${area} is not a section of DOMAIN_MODEL_MAP.md`);
    else assert.match(area, /^нет: .{20,}/u, `${row[0]}: the area is a map section number or "нет: <reason>"`);
  }
});

test('the contract link exists and is named for the module by the map area or by the area README', () => {
  for (const row of rows) {
    const link = /\[`([^`]+)`\]\(\.\/([^)]+)\)/u.exec(row[2]);
    assert.ok(link, `${row[0]}: the contract is a link like [\`areas/x.md\`](./areas/x.md)`);
    const target = link[2];
    assert.ok(existsSync(join(root, contracts, target)), `${row[0]}: ${target} does not exist`);
    const name = row[0].replaceAll('`', '');
    const fromMap = /^\d+$/u.test(row[1]) ? (mapAreas.get(row[1]) ?? '') : '';
    const fromReadme = readmeRow(name);
    const file = target.split('/').pop();
    assert.ok(
      fromMap.includes(`](./${target})`) || fromReadme.includes(file),
      `${row[0]}: ${target} is named neither on the "Контракт области:" line of map area ${row[1]} nor in the area README row of the module`,
    );
  }
});

test('the glossary names the term of every module', () => {
  for (const row of rows) assert.ok(glossaryTerms.some((term) => term.includes(row[3])), `${row[0]}: glossary has no bold term containing "${row[3]}"`);
});

test('observability: a metric that exists in OBSERVABILITY.md, HTTP for a module with a controller, or an explicit "нет: reason"', () => {
  for (const row of rows) {
    const value = row[4];
    const name = row[0].replaceAll('`', '');
    const metric = /^`(lms_[a-z0-9_]+)`$/u.exec(value);
    if (metric) assert.ok(metrics.has(metric[1]), `${row[0]}: metric ${metric[1]} is not in the OBSERVABILITY.md table`);
    else if (value === '`HTTP`') assert.ok(hasController(name), `${row[0]}: HTTP is only for a module with a controller; give a metric or "нет: <reason>"`);
    else assert.match(value, /^нет: .{20,}/u, `${row[0]}: observability is a metric, HTTP, or "нет: <reason>"`);
  }
  assert.ok(metrics.has('lms_http_requests_total'), 'the HTTP metric must stay in the table');
});

test('a module without a controller cannot claim HTTP and a module with one needs HTTP or its own metric', () => {
  for (const row of rows) {
    const name = row[0].replaceAll('`', '');
    if (!hasController(name)) assert.notEqual(row[4], '`HTTP`', `${row[0]} has no controller`);
    else assert.ok(row[4] === '`HTTP`' || row[4].startsWith('`lms_'), `${row[0]} has routes: observability must be HTTP or a metric`);
  }
});
