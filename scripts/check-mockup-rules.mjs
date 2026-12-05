// Fails when a pull request weakens the "check against the mockup" rules of the test editor:
// a rule removed, a rule postponed to a later PR, or `currentPr` lowered.
// Usage: node scripts/check-mockup-rules.mjs <base-ref>   (e.g. origin/main)
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const file = 'apps/e2e/mockup-reference/rules.json';
const baseRef = process.argv[2] ?? 'origin/main';
const now = JSON.parse(readFileSync(file, 'utf8'));
let base;
try {
  base = JSON.parse(execFileSync('git', ['show', `${baseRef}:${file}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
} catch {
  console.log(`${file} is not in ${baseRef}: nothing to compare with.`);
  process.exit(0);
}
const problems = [];
if (now.currentPr < base.currentPr) problems.push(`currentPr went down: ${base.currentPr} -> ${now.currentPr}`);
for (const before of base.rules) {
  const after = now.rules.find((rule) => rule.name === before.name);
  if (!after) problems.push(`rule removed: ${before.name}`);
  else if (after.fromPr > before.fromPr) problems.push(`rule postponed: ${before.name} (${before.fromPr} -> ${after.fromPr})`);
}
if (problems.length > 0) {
  console.error(`Mockup rules were weakened (${file}):\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log(`Mockup rules are not weaker than in ${baseRef} (${base.rules.length} -> ${now.rules.length} rules).`);
