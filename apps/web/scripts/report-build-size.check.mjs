import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { assetChanges, readBuild, renderReport } from './report-build-size.mjs';

const login = 'src/app/LoginPage.tsx';
const materials = 'src/app/LearnerMaterialsPage.tsx';
const reader = 'src/app/LearnerLongreadPage.tsx';
const readerBody = 'src/features/longread-reader/LongreadLessonReader.tsx';

async function fixture(t, { hash = 'aaaaaaaa', loginContent = 'log', extra = {} } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'web-build-size-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(join(dir, 'assets'));
  const loginChunk = `assets/login-${hash}.js`;
  const manifest = {
    'index.html': { file: 'assets/index.js', css: ['assets/base.css'], imports: ['_shared'], dynamicImports: [login, materials, reader] },
    _shared: { file: 'assets/shared.js', css: ['assets/base.css'], imports: ['index.html'] },
    [login]: { file: loginChunk, imports: ['_shared'] },
    [materials]: { file: 'assets/materials.js', imports: ['_shared'] },
    [reader]: { file: 'assets/reader.js', dynamicImports: [readerBody] },
    [readerBody]: { file: 'assets/reader-body.js', css: ['assets/reader.css'], dynamicImports: ['_optional'] },
    _optional: { file: 'assets/optional.js' },
  };
  const files = {
    'offline-assets.json': JSON.stringify(manifest),
    'index.html': '<script src="/theme-init.js"></script><link rel="stylesheet" href="/assets/base.css">',
    'theme-init.js': 'theme',
    'assets/index.js': 'app',
    'assets/shared.js': 'shared',
    'assets/base.css': 'css',
    [loginChunk]: loginContent,
    'assets/materials.js': 'list',
    'assets/reader.js': 'page',
    'assets/reader-body.js': 'body',
    'assets/reader.css': 'style',
    'assets/optional.js': 'lazy',
    ...extra,
  };
  await Promise.all(Object.entries(files).map(([name, contents]) => writeFile(join(dir, name), contents)));
  return readBuild(dir);
}

test('deduplicates shared assets and counts the reader screen without deferred widgets', async (t) => {
  const build = await fixture(t);
  assert.deepEqual(build.totals, { CSS: 8, JavaScript: 33 });
  assert.deepEqual(build.initial, {
    login: { CSS: 3, JavaScript: 17 },
    materials: { CSS: 3, JavaScript: 18 },
    reader: { CSS: 8, JavaScript: 22 },
  });
  assert.deepEqual(assetChanges(build, build), []);
  const summary = renderReport(build, build);
  assert.match(summary, /\| Вся сборка \| CSS \| 8 \| 8 \| 0 \|/);
  assert.match(summary, /\| Читатель \| JavaScript \| 22 \| 22 \| 0 \|/);
});

test('matches hashed filenames and accounts for renames, additions and removals', async (t) => {
  const [before, hashOnly, after] = await Promise.all([
    fixture(t, { extra: { 'assets/old.css': 'discard', 'assets/old-name.js': 'relocate' } }),
    fixture(t, { hash: 'bbbbbbbb', extra: { 'assets/old.css': 'discard', 'assets/old-name.js': 'relocate' } }),
    fixture(t, {
      hash: 'bbbbbbbb',
      loginContent: 'longer',
      extra: { 'assets/new.css': 'added', 'assets/new-name.js': 'relocate' },
    }),
  ]);
  assert.deepEqual(assetChanges(before, hashOnly), []);
  assert.deepEqual(assetChanges(before, after).map(([old, next]) => [old?.file, next?.file]), [
    [undefined, 'assets/new.css'],
    ['assets/login-aaaaaaaa.js', 'assets/login-bbbbbbbb.js'],
    ['assets/old-name.js', 'assets/new-name.js'],
    ['assets/old.css', undefined],
  ]);
  const summary = renderReport(before, after);
  assert.match(summary, /\| Вся сборка \| CSS \| 15 \| 13 \| -2 \|/);
  assert.match(summary, /\| Вход \| JavaScript \| 17 \| 20 \| \+3 \|/);
});

test('the production CSS check rejects a build one byte over its budget', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'web-css-budget-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const checker = join(dir, 'scripts', 'check-css-bundle.mjs');
  const assets = join(dir, 'dist', 'assets');
  await Promise.all([mkdir(join(dir, 'scripts')), mkdir(assets, { recursive: true })]);
  await copyFile(new URL('./check-css-bundle.mjs', import.meta.url), checker);
  const css = join(assets, 'test.css');
  await writeFile(join(assets, 'first.css'), '');
  await writeFile(join(dir, 'dist', 'index.html'), '<link rel="stylesheet" crossorigin href="/assets/first.css">');
  await writeFile(css, Buffer.alloc(390_000));
  assert.equal(spawnSync(process.execPath, [checker]).status, 0);
  await writeFile(css, Buffer.alloc(390_000 + 1));
  const overBudget = spawnSync(process.execPath, [checker], { encoding: 'utf8' });
  assert.equal(overBudget.status, 1);
  assert.match(overBudget.stderr, /exceeds the .* budget by 1 B/);
});

test('the production CSS check rejects styles of the first opening over their own budget', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'web-css-first-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const checker = join(dir, 'scripts', 'check-css-bundle.mjs');
  const assets = join(dir, 'dist', 'assets');
  await Promise.all([mkdir(join(dir, 'scripts')), mkdir(assets, { recursive: true })]);
  await copyFile(new URL('./check-css-bundle.mjs', import.meta.url), checker);
  await writeFile(join(dir, 'dist', 'index.html'), '<link rel="stylesheet" crossorigin href="/assets/first.css">');
  await writeFile(join(assets, 'first.css'), Buffer.alloc(80_000));
  assert.equal(spawnSync(process.execPath, [checker]).status, 0);
  await writeFile(join(assets, 'first.css'), Buffer.alloc(80_000 + 1));
  const overBudget = spawnSync(process.execPath, [checker], { encoding: 'utf8' });
  assert.equal(overBudget.status, 1);
  assert.match(overBudget.stderr, /first opening exceeds the .* budget by 1 B/);
});
