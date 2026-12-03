import assert from 'node:assert/strict';
import test from 'node:test';

import { parseChangelog, readChangelog } from './changelog.mjs';

const entry = (heading, langs = ['RU', 'EN', 'KK', 'ZH']) =>
  `${heading}\n\n${langs.map((l) => `- ${l} · Text ${l}`).join('\n')}\n`;

test('CHANGELOG.md follows the format: PR number, section and four languages for every entry', () => {
  const { entries, errors } = readChangelog();
  assert.deepEqual(errors, []);
  assert.ok(entries.length > 0);
});

test('accepts one PR, a range and a list of ranges', () => {
  const text = [entry('## PR 5 · Added · A'), entry('## PR 5–9 · Changed · B'), entry('## PR 5-9, 12 · Fixed · C')].join('\n');
  const { entries, errors } = parseChangelog(text);
  assert.deepEqual(errors, []);
  assert.equal(entries.length, 3);
});

test('rejects a heading without a PR number or with an unknown section', () => {
  assert.ok(parseChangelog(entry('## Longread templates')).errors.length > 0);
  assert.ok(parseChangelog(entry('## PR 5 · Improved · A')).errors.length > 0);
});

test('rejects an entry that misses a language or repeats one', () => {
  assert.match(parseChangelog(entry('## PR 5 · Added · A', ['RU', 'EN', 'KK'])).errors.join('\n'), /no ZH line/u);
  assert.match(parseChangelog(entry('## PR 5 · Added · A', ['RU', 'RU', 'EN', 'KK', 'ZH'])).errors.join('\n'), /RU is written twice/u);
});

test('rejects a line that is not a language line', () => {
  const text = `${entry('## PR 5 · Added · A')}\nsome free text\n`;
  assert.match(parseChangelog(text).errors.join('\n'), /not a "- <RU\|EN\|KK\|ZH>/u);
});

test('rejects personal data and keys', () => {
  const cases = [
    'Write to anna@example.com',
    'Call +7 701 123 45 67',
    'Open https://app.example.com/join?token=abc',
    'Key sk-abcdefghijklmnopqrstuvwx',
    'Hash 0123456789abcdef0123456789abcdef',
  ];
  for (const sample of cases) {
    const text = entry('## PR 5 · Added · A').replace('Text RU', sample);
    assert.ok(parseChangelog(text).errors.length > 0, sample);
  }
});

test('an empty file has no entries', () => {
  assert.match(parseChangelog('# Changelog\n').errors.join('\n'), /no entries/u);
});
