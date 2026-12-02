import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('../', import.meta.url));
const read = (path) => readFileSync(resolve(repoRoot, path), 'utf8');

const schemaModels = [...read('apps/api/prisma/schema.prisma').matchAll(/^model (\w+) /gm)].map((m) => m[1]);
const map = read('docs/contracts/DOMAIN_MODEL_MAP.md');
const sections = map.split(/^## /m).slice(1).filter((s) => /^\d+\./.test(s));

test('domain model map names every Prisma model in exactly one area', () => {
  assert.ok(schemaModels.length > 0, 'schema must declare models');
  for (const model of schemaModels) {
    const areas = sections.filter((s) => s.match(/^Модели: .*$/m)?.[0].includes(`\`${model}\``));
    assert.equal(
      areas.length,
      1,
      `model ${model} must be listed in exactly one "Модели:" line of docs/contracts/DOMAIN_MODEL_MAP.md (found ${areas.length}). Add it to its area and describe its lifecycle.`,
    );
  }
});

test('domain model map has no model that is gone from Prisma', () => {
  const listed = sections.flatMap((s) => [...(s.match(/^Модели: .*$/m)?.[0] ?? '').matchAll(/`(\w+)`/g)].map((m) => m[1]));
  for (const name of listed) assert.ok(schemaModels.includes(name), `map lists ${name}, which is not a Prisma model any more`);
});
