import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('../', import.meta.url));
const read = (path) => readFileSync(resolve(repoRoot, path), 'utf8');

test('AGENTS.md keeps the documentation duty for every AI agent', () => {
  const agents = read('AGENTS.md');
  assert.match(agents, /## Документация обязательна для каждого ИИ-агента/);
  for (const needle of ['DOMAIN_MODEL_MAP.md', 'GLOSSARY.md', 'ADR', 'MIGRATION_BACKUP_POLICY.md', 'Docs-Impact']) {
    assert.ok(agents.includes(needle), `AGENTS.md documentation duty must mention ${needle}`);
  }
});

test('AGENTS.md keeps accuracy and branch rules against typical AI mistakes', () => {
  const agents = read('AGENTS.md');
  assert.match(agents, /## Точность и порядок работы: правила против типовых ошибок ИИ/);
  for (const needle of ['Факт в документе только из кода', 'Новая ветка на каждый PR', 'git ls-remote', 'Самопроверка до PR', 'force-push', 'пометки «не проверено»']) {
    assert.ok(agents.includes(needle), `AGENTS.md accuracy rules must mention ${needle}`);
  }
});

test('pull request template keeps the documentation checklist', () => {
  const template = read('.github/pull_request_template.md');
  assert.match(template, /### Документация \(обязательно для любого агента/);
  assert.match(template, /DOMAIN_MODEL_MAP\.md/);
  assert.match(template, /Docs-Impact:/);
});

test('CLAUDE.md still defers to AGENTS.md', () => {
  assert.match(read('CLAUDE.md'), /AGENTS\.md/);
});
