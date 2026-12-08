import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const baselinePath = 'knip-baseline.json';
const options = { cwd: root, encoding: 'utf8' };
const baselineIds = (json) => new Set(
  JSON.parse(json).flatMap(({ issues }) => issues.map((issue) => JSON.stringify(issue))),
);

const baseline = baselineIds(readFileSync(new URL(baselinePath, root), 'utf8'));
const baseSha = process.env.KNIP_BASE_SHA;
let previousBaseline = baseline;
if (baseSha) {
  const tracked = execFileSync('git', ['ls-tree', '--name-only', baseSha, '--', baselinePath], options);
  if (tracked.trim()) {
    previousBaseline = baselineIds(execFileSync('git', ['show', `${baseSha}:${baselinePath}`], options));
  }
}

const knip = fileURLToPath(new URL('node_modules/knip/bin/knip.js', root));
const result = spawnSync(process.execPath, [knip, '--no-progress', '--reporter', 'json'], {
  ...options,
  stdio: ['ignore', 'pipe', 'inherit'],
});
if (result.error) throw result.error;
if (result.status !== 0 && result.status !== 1) process.exit(result.status || 2);

const { issues } = JSON.parse(result.stdout);
const current = new Set(issues.flatMap(({ file, ...kinds }) =>
  Object.entries(kinds).flatMap(([kind, items]) =>
    items.map(({ name }) => JSON.stringify([kind, file, name])),
  ),
));

const failures = [
  ['KNIP_NEW', current.difference(baseline)],
  ['KNIP_STALE', baseline.difference(current)],
  ['KNIP_BASELINE_GROWTH', baseline.difference(previousBaseline)],
];
for (const [code, ids] of failures) {
  for (const id of [...ids].sort()) console.error(code, id);
  if (ids.size) process.exitCode = 1;
}
