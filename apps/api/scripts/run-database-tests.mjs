/**
 * The database tests in two processes side by side (plan 28.17): the sweep of every address against two organizations
 * takes as long as all the others together, so it gets its own database on the same server and runs at the same time.
 * With arguments, jest is started once with them, as before.
 */
import { spawn, spawnSync } from 'node:child_process';

const SWEEP = 'organization-isolation-sweep';
const base = ['--config', 'jest.database.config.cjs', '--runInBand', '--reporters=default', '--reporters=github-actions'];
const extra = process.argv.slice(2).filter((argument) => argument !== '--');

function jest(args, databaseUrl, stdio) {
  // A name filter goes first: after `--reporters` jest would read it as one more reporter.
  return spawn('jest', [...args, ...base], { env: { ...process.env, DATABASE_URL: databaseUrl }, stdio });
}
const finished = (child) => new Promise((resolve) => child.on('close', (code) => resolve(code ?? 1)));

/** `lms_test` becomes `lms_test_sweep`: still a test database, and `migrate deploy` creates it when it is missing. */
function sweepDatabase(databaseUrl) {
  const url = new URL(databaseUrl);
  url.pathname = `${url.pathname}_sweep`;
  const migrated = spawnSync('prisma', ['migrate', 'deploy'], { env: { ...process.env, DATABASE_URL: url.href }, stdio: ['ignore', 'ignore', 'inherit'] });
  if (migrated.status !== 0) throw new Error('The database of the sweep could not be prepared');
  return url.href;
}

async function run() {
  const databaseUrl = process.env['DATABASE_URL'];
  if (extra.length || !databaseUrl) return finished(jest(extra, databaseUrl, 'inherit'));
  const sweep = jest([`--testPathPatterns=${SWEEP}`], sweepDatabase(databaseUrl), ['ignore', 'pipe', 'pipe']);
  const held = [];
  sweep.stdout.on('data', (chunk) => held.push(chunk));
  sweep.stderr.on('data', (chunk) => held.push(chunk));
  const sweepDone = finished(sweep);
  const others = await finished(jest([`--testPathIgnorePatterns=${SWEEP}`], databaseUrl, 'inherit'));
  const swept = await sweepDone;
  process.stdout.write(Buffer.concat(held));
  return others || swept;
}

process.exitCode = await run();
