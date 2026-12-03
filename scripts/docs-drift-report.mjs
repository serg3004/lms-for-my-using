#!/usr/bin/env node
// PR 607: monthly comparison of the documents with the code. Runs the checks that need no install (node only) and the
// staleness report, then writes a Markdown report. `--out <file>` writes it; the exit code is 0 either way: the workflow
// reads `drift=true|false` from the file `--github-output` names, so a red month does not look like a broken job.
import { spawnSync } from 'node:child_process';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { staleDocuments } from './docs-staleness.mjs';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));

/** Checks that compare documents with code and need only node. The per-PR gates run the same tests; this catches what slipped between them. */
export const CHECKS = [
  { name: 'Паспорт модуля: каждый модуль API', file: 'scripts/module-passport.test.mjs' },
  { name: 'Контракты областей: модули, права, роли', file: 'scripts/area-contracts.test.mjs' },
  { name: 'Карта моделей: каждая модель Prisma', file: 'scripts/domain-model-map.test.mjs' },
  { name: 'Метрики: таблица наблюдаемости и код', file: 'scripts/observability-docs.test.mjs' },
  { name: 'Разделённые контракты API и индекс', file: 'scripts/api-contracts-split.test.mjs' },
  { name: 'Ссылки и якоря документов', file: 'scripts/docs-final-integrity.test.mjs' },
];

export function runCheck(check) {
  const result = spawnSync('node', ['--test', check.file], { cwd: repoRoot, encoding: 'utf8' });
  if (result.status === 0) return { ...check, ok: true, details: [] };
  const details = [...`${result.stdout}\n${result.stderr}`.matchAll(/^\s*error: ['|]?-?\s*([^\n]+)$/gmu)].map((match) => match[1].trim()).slice(0, 8);
  return { ...check, ok: false, details: details.length > 0 ? details : ['тест упал, подробности в журнале запуска'] };
}

export function buildReport({ stale, checks, date = new Date().toISOString().slice(0, 10) }) {
  const failed = checks.filter((check) => !check.ok);
  const lines = [`# Сверка документации с кодом: ${date}`, '', 'Отчёт собран автоматически (`docs-drift`, раз в месяц). Расхождения нужно закрыть правкой документа или кода; когда их не останется, задача закроется сама.', ''];
  lines.push('## Документы отстают от кода', '');
  if (stale.length === 0) lines.push('Ни один документ-владелец не отстаёт от кода своей области.');
  else for (const item of stale) lines.push(`- \`${item.mapping}\`: ни один документ не менялся после \`${item.source}\` (отставание ${item.days} дн.)`);
  lines.push('', '## Проверки сверки', '');
  for (const check of checks) {
    lines.push(`- ${check.ok ? '✅' : '❌'} ${check.name} (\`${check.file}\`)`);
    for (const detail of check.details) lines.push(`  - ${detail}`);
  }
  lines.push('', `Итого: ${stale.length} отстающих областей, ${failed.length} упавших проверок.`);
  return { text: `${lines.join('\n')}\n`, drift: stale.length > 0 || failed.length > 0 };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const config = JSON.parse(readFileSync(`${repoRoot}docs/_meta/ownership.json`, 'utf8'));
  const report = buildReport({ stale: staleDocuments(config), checks: CHECKS.map(runCheck) });
  const out = process.argv[process.argv.indexOf('--out') + 1];
  if (process.argv.includes('--out') && out) writeFileSync(out, report.text);
  else process.stdout.write(report.text);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `drift=${report.drift}\n`);
}
