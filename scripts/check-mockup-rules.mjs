// Fails when a pull request weakens the "check against the mockup" rules (test editor and longread editor):
// a rule or a checked screen removed, postponed to a later PR, or `currentPr` lowered.
// Usage: node scripts/check-mockup-rules.mjs <base-ref>   (e.g. origin/main)
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const files = ['apps/e2e/mockup-reference/rules.json', 'apps/e2e/mockup-reference/longread-rules.json'];
const baseRef = process.argv[2] ?? 'origin/main';
const problems = [];
for (const file of files) {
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
