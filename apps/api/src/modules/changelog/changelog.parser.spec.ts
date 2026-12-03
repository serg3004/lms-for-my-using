import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { parseChangelog } from './changelog.parser.js';

const entry = (heading: string, languages = ['RU', 'EN', 'KK', 'ZH']) =>
  `${heading}\n\n${languages.map((language) => `- ${language} · Text ${language}`).join('\n')}\n`;

describe('parseChangelog', () => {
  it('reads PR, section, title and the four languages of each entry, in file order', () => {
    const entries = parseChangelog(`# Changelog\n\nintro\n\n${entry('## PR 7 · Added · First')}\n${entry('## PR 3–5 · Fixed · Second')}`);
    expect(entries).toEqual([
      { pr: '7', section: 'Added', title: 'First', texts: { ru: 'Text RU', en: 'Text EN', kk: 'Text KK', zh: 'Text ZH' } },
      { pr: '3–5', section: 'Fixed', title: 'Second', texts: { ru: 'Text RU', en: 'Text EN', kk: 'Text KK', zh: 'Text ZH' } },
    ]);
  });

  it('skips an entry with a missing language or a heading outside the format instead of showing half of it', () => {
    const text = [entry('## PR 7 · Added · No Chinese', ['RU', 'EN', 'KK']), entry('## Longread templates'), entry('## PR 9 · Changed · Good')].join('\n');
    expect(parseChangelog(text).map((item) => item.pr)).toEqual(['9']);
  });

  it('ignores the format example in an indented block above the entries', () => {
    expect(parseChangelog('    ## PR <number> · Added · <title>\n    - RU · ...\n')).toEqual([]);
  });

  it('parses the real CHANGELOG.md of the repository with every entry complete', () => {
    const text = readFileSync(join(process.cwd(), '..', '..', 'CHANGELOG.md'), 'utf8');
    const headings = text.split('\n').filter((line) => line.startsWith('## '));
    expect(headings.length).toBeGreaterThan(0);
    expect(parseChangelog(text)).toHaveLength(headings.length);
  });
});
