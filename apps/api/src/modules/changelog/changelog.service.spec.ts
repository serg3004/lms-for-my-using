import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { ChangelogService } from './changelog.service.js';

describe('ChangelogService', () => {
  const original = process.env.CHANGELOG_FILE;
  afterEach(() => {
    if (original === undefined) delete process.env.CHANGELOG_FILE;
    else process.env.CHANGELOG_FILE = original;
  });

  it('reads the file named by CHANGELOG_FILE once', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'changelog-'));
    const file = join(directory, 'CHANGELOG.md');
    writeFileSync(file, '## PR 1 · Added · A\n\n- RU · а\n- EN · a\n- KK · а\n- ZH · 甲\n');
    process.env.CHANGELOG_FILE = file;
    const service = new ChangelogService();
    expect(await service.list()).toHaveLength(1);
    rmSync(directory, { recursive: true });
    expect(await service.list()).toHaveLength(1);
  });

  it('finds the repository file when nothing is configured', async () => {
    delete process.env.CHANGELOG_FILE;
    expect((await new ChangelogService().list()).length).toBeGreaterThan(0);
  });
});
