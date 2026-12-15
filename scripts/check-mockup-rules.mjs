// Fails when a pull request weakens the "check against the mockup" rules of the single reference «Управление обучением»
// (apps/e2e/mockup-reference/admin-rules.json, created in PR 644; the rules of the old references are archived and not run):
// a rule or a checked screen removed, postponed to a later PR, or `currentPr` lowered.
// Usage: node scripts/check-mockup-rules.mjs <base-ref>   (e.g. origin/main)
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const files = ['apps/e2e/mockup-reference/admin-rules.json'];
const baseRef = process.argv[2] ?? 'origin/main';
const problems = [];
for (const file of files) {
  if (!existsSync(file)) {
    console.log(`${file} does not exist yet (it is created in PR 644): nothing to check.`);
    continue;
  }
  const now = JSON.parse(readFileSync(file, 'utf8'));
  let base;
  try {
    base = JSON.parse(execFileSync('git', ['show', `${baseRef}:${file}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
  } catch {
    console.log(`${file} is not in ${baseRef}: nothing to compare with.`);
    continue;
  }
  if (now.currentPr < base.currentPr) problems.push(`${file}: currentPr went down: ${base.currentPr} -> ${now.currentPr}`);
  for (const list of ['rules', 'screens']) {
    for (const before of base[list] ?? []) {
      const after = (now[list] ?? []).find((item) => item.name === before.name);
      if (!after) problems.push(`${file}: ${list === 'rules' ? 'rule' : 'screen'} removed: ${before.name}`);
      else if (after.fromPr > before.fromPr) problems.push(`${file}: ${list === 'rules' ? 'rule' : 'screen'} postponed: ${before.name} (${before.fromPr} -> ${after.fromPr})`);
    }
  }
  console.log(`${file} is not weaker than in ${baseRef} (${(base.rules ?? []).length} -> ${(now.rules ?? []).length} rules).`);
}
if (problems.length > 0) {
  console.error(`Mockup rules were weakened:\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
