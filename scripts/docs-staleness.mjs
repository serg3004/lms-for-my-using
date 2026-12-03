#!/usr/bin/env node
// PR 605: which owner documents were not changed after the code of their area changed.
// `docs-impact` already blocks a PR that changes mapped code without touching one of its documents; this report shows the
// state of the repository as a whole, for the documentation review. It prints and exits 0; with `--strict` it exits 1.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { listTrackedFiles, matchesGlob } from './docs-impact.mjs';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));

function lastChange(path) {
  const result = spawnSync('git', ['log', '-1', '--format=%ct', '--', path], { cwd: repoRoot, encoding: 'utf8' });
  return Number((result.stdout ?? '').trim()) || 0;
}

export function staleDocuments(config, tracked = listTrackedFiles(repoRoot), changeTime = lastChange) {
  const stale = [];
  for (const mapping of config.mappings) {
    const sources = tracked.filter((path) => mapping.sourceGlobs.some((glob) => matchesGlob(path, glob)));
    const newest = sources.map((path) => ({ path, time: changeTime(path) })).sort((a, b) => b.time - a.time)[0];
    if (!newest) continue;
    const newestDoc = Math.max(...mapping.manualTargets.map(changeTime));
    if (newestDoc < newest.time) {
      stale.push({ mapping: mapping.id, source: newest.path, days: Math.round((newest.time - newestDoc) / 86400) });
    }
  }
  return stale;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const config = JSON.parse(readFileSync(`${repoRoot}docs/_meta/ownership.json`, 'utf8'));
  const stale = staleDocuments(config);
  for (const item of stale) console.log(`${item.mapping}: none of its documents changed since ${item.source} (${item.days} days behind)`);
  console.log(stale.length === 0 ? 'No owner document is behind the code of its area.' : `${stale.length} area(s) have documents behind their code.`);
  if (stale.length > 0 && process.argv.includes('--strict')) process.exit(1);
}
