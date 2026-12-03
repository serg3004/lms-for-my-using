import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { Injectable } from '@nestjs/common';

import { parseChangelog, type ChangelogEntry } from './changelog.parser.js';

/**
 * Where CHANGELOG.md lies: `CHANGELOG_FILE` when set, the image copy next to `dist` (the Dockerfile puts it there),
 * and the repository root when the API runs from the source tree.
 */
export function changelogCandidates(env: NodeJS.ProcessEnv = process.env): string[] {
  const here = dirname(fileURLToPath(import.meta.url));
  return [
    ...(env.CHANGELOG_FILE ? [env.CHANGELOG_FILE] : []),
    join(process.cwd(), 'CHANGELOG.md'),
    join(here, '../../../../../CHANGELOG.md'),
  ];
}

@Injectable()
export class ChangelogService {
  private cache: ChangelogEntry[] | null = null;

  /** The file does not change while the process runs (it is part of the image), so it is read once. */
  async list(): Promise<ChangelogEntry[]> {
    if (this.cache) return this.cache;
    for (const path of changelogCandidates()) {
      try {
        this.cache = parseChangelog(await readFile(path, 'utf8'));
        return this.cache;
      } catch {
        // try the next place
      }
    }
    return [];
  }
}
