import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('../', import.meta.url));

function read(path) {
  return readFileSync(resolve(repoRoot, path), 'utf8');
}

function markdownFilesRecursively(relativeDirectory) {
  const directory = resolve(repoRoot, relativeDirectory);
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const relativePath = `${relativeDirectory}/${entry.name}`;
    if (entry.isDirectory()) return markdownFilesRecursively(relativePath);
    return entry.isFile() && entry.name.endsWith('.md') ? [relativePath] : [];
  });
}

const currentMarkdown = [
  'README.md',
  'AGENTS.md',
  'CLAUDE.md',
  'docs/README.md',
  'docs/AI_AGENT_STARTER_PROMPT.md',
  'docs/PROJECT_SOURCE_OF_TRUTH.md',
  'docs/documentation_full_remediation_plan_pdca_v3.md',
  'docs/lms-ui-prototypes-complete/README.md',
  'infra/railway/README.md',
  ...['docs/product', 'docs/architecture', 'docs/contracts', 'docs/runbooks', 'docs/quality', 'docs/status']
    .flatMap(markdownFilesRecursively),
];

const currentTextWithDocPaths = [
  ...currentMarkdown,
  '.env.production.example',
  'infra/docker/.env.example',
];

test('DOC-12 closes transitional artifacts while preserving migration history', () => {
  assert.ok(!existsSync(resolve(repoRoot, 'docs/_meta/path-map.json')), 'DOC-07 temporary path map must be closed');

  for (const path of [
    'docs/archive/remediation/PROJECT_SOURCE_OF_TRUTH_PRE_DOC12.md',
    'docs/archive/remediation/documentation_full_remediation_plan_pdca_v3.md',
    'docs/archive/remediation/path-map-doc07.json',
    'docs/archive/remediation/MVP_DEFINITION_OF_DONE_PRE_DOC12.md',
    'docs/archive/remediation/MVP_READINESS_DASHBOARD_PRE_DOC12.md',
    'docs/archive/remediation/RELEASE_GATE_PRE_DOC12.md',
    'docs/archive/remediation/ENTITY_TECHSPEC_IMPLEMENTED_PRE_DOC12.md',
    'docs/archive/remediation/ENTITY_TECHSPEC_UNIMPLEMENTED_PRE_DOC12.md',
  ]) {
    assert.ok(existsSync(resolve(repoRoot, path)), `DOC-12 remediation archive is missing: ${path}`);
  }

  assert.match(read('docs/PROJECT_SOURCE_OF_TRUTH.md'), /SUPERSEDED/);
  assert.match(read('docs/documentation_full_remediation_plan_pdca_v3.md'), /COMPLETED \/ SUPERSEDED/);
  assert.match(read('docs/product/MVP_DEFINITION_OF_DONE.md'), /SUPERSEDED/);
  assert.match(read('docs/status/MVP_READINESS_DASHBOARD.md'), /SUPERSEDED/);
  assert.match(read('docs/contracts/ENTITY_TECHSPEC_IMPLEMENTED.md'), /SUPERSEDED/);
  assert.match(read('docs/product/future/ENTITY_TECHSPEC_UNIMPLEMENTED.md'), /SUPERSEDED/);
});

test('current documentation map no longer exposes transitionals as current entry points', () => {
  const docsReadme = read('docs/README.md');
  assert.doesNotMatch(docsReadme, /docs\/_meta\/path-map\.json/);

  const entryPoints = docsReadme.match(/## Current entry points[\s\S]*?(?=\n## |$)/)?.[0];
  assert.ok(entryPoints, 'Current entry points section is missing');
  assert.doesNotMatch(entryPoints, /documentation_full_remediation_plan_pdca_v3/);
  assert.doesNotMatch(entryPoints, /MVP_DEFINITION_OF_DONE/);
  assert.doesNotMatch(entryPoints, /MVP_READINESS_DASHBOARD/);
});

test('volatile inventories are derived or explicitly retired instead of hand-maintained', () => {
  const architecture = read('docs/architecture/ARCHITECTURE_MODULE_BOUNDARIES.md');
  const rbac = read('docs/contracts/API_RBAC_MATRIX.md');
  const implementedEntities = read('docs/contracts/ENTITY_TECHSPEC_IMPLEMENTED.md');
  const futureEntities = read('docs/product/future/ENTITY_TECHSPEC_UNIMPLEMENTED.md');

  assert.match(architecture, /generated\/MODULES\.md/);
  assert.doesNotMatch(architecture, /Current production `AppModule` imports/);
  assert.match(rbac, /generated\/RBAC\.md/);
  assert.doesNotMatch(rbac, /^\| Resource\/action \|/m);
  assert.doesNotMatch(rbac, /on \d+ controllers:/);
  assert.match(implementedEntities, /generated\/ENTITIES\.md/);
  assert.match(implementedEntities, /generated\/RBAC\.md/);
  assert.match(futureEntities, /non-authoritative/);
  assert.match(futureEntities, /GitHub Issue\/Project/);
});

test('archived development ledger is provenance, never the current writable work owner', () => {
  const dependencyPolicy = read('docs/quality/DEPENDENCY_UPDATE_POLICY.md');
  const docsReadme = read('docs/README.md');

  assert.match(dependencyPolicy, /GitHub Issues\/Project/);
  assert.match(dependencyPolicy, /docs\/archive\/development-ledger\/DEVELOPMENT_PLAN\.md/);
  assert.doesNotMatch(dependencyPolicy, /authoritative stage status is maintained in `docs\/(?:archive\/development-ledger\/)?DEVELOPMENT_PLAN\.md`/i);
  assert.match(docsReadme, /Active implementation work \| GitHub Issues\/Project/);
});

test('repository-local documentation paths in current text/config point to existing files', () => {
  const staleReferences = [];

  for (const relativePath of new Set(currentTextWithDocPaths)) {
    const content = read(relativePath);
    const referencedPaths = [...content.matchAll(/\b(docs\/[A-Za-z0-9_.\/-]+\.md)\b/g)].map((match) => match[1]);
    for (const referencedPath of referencedPaths) {
      if (!existsSync(resolve(repoRoot, referencedPath))) {
        staleReferences.push(`${referencedPath} <- ${relativePath}`);
      }
    }
  }

  assert.deepEqual(staleReferences, [], `stale repository documentation paths:\n${staleReferences.join('\n')}`);
});

test('root navigation points to the single documentation map', () => {
  const rootReadme = read('README.md');
  assert.match(rootReadme, /docs\/README\.md/);
  assert.match(read('docs/README.md'), /единственная current карта документации/);
});

test('final DOC-12 evidence report exists', () => {
  assert.ok(
    existsSync(resolve(repoRoot, 'docs/evidence/audits/DOC_12_FINAL_INTEGRITY_AUDIT_2026-08-27.md')),
    'DOC-12 final evidence report is missing',
  );
});
const headingSlug = (heading) => heading.toLowerCase().replace(/[^\p{L}\p{N}_\- ]/gu, '').replaceAll(' ', '-');

function anchorsOf(path) {
  const text = read(path).replace(/^```[\s\S]*?^```/gmu, '');
  const seen = new Map();
  return new Set([...text.matchAll(/^#{1,6} +(.+?) *#*$/gmu)].map((match) => {
    const base = headingSlug(match[1].replace(/[`*_]|\[([^\]]*)\]\([^)]*\)/gu, '$1'));
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return count === 0 ? base : `${base}-${count}`;
  }));
}

test('internal links of current documentation open an existing file and, for Markdown, an existing heading', () => {
  const broken = [];
  for (const file of currentMarkdown) {
    const text = read(file).replace(/^```[\s\S]*?^```/gmu, '').replace(/`[^`\n]*`/gu, (code) => (code.includes('](') ? '' : code));
    for (const [, target, anchor] of text.matchAll(/\]\(([^)#\s]+)(?:#([^)\s]*))?\)/gu)) {
      if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/iu.test(target)) continue;
      const resolved = resolve(repoRoot, file, '..', target);
      if (!existsSync(resolved)) {
        broken.push(`${file}: ${target}`);
        continue;
      }
      if (anchor && resolved.endsWith('.md') && !anchorsOf(resolved.slice(repoRoot.length)).has(anchor.toLowerCase())) {
        broken.push(`${file}: ${target}#${anchor}`);
      }
    }
  }
  assert.deepEqual(broken, []);
});

test('every document named as a manual target of the owner manifest exists and is current documentation', () => {
  const ownership = JSON.parse(read('docs/_meta/ownership.json'));
  for (const mapping of ownership.mappings) {
    for (const target of mapping.manualTargets) {
      assert.ok(existsSync(resolve(repoRoot, target)), `${mapping.id}: ${target} does not exist`);
      assert.ok(currentTextWithDocPaths.includes(target) || target.startsWith('docs/contracts/api/'), `${mapping.id}: ${target} is not in the current documentation set`);
    }
  }
});

test('docs/README.md lists plans as separate short lines and stays readable on one screen', () => {
  const readme = read('docs/README.md');
  assert.match(readme, /^## Plans$/mu);
  const tooLong = readme.split('\n').map((line, index) => ({ index: index + 1, length: line.length, text: line })).filter(({ length, text }) => length > 320 && text.startsWith('- '));
  assert.deepEqual(tooLong, [], 'a list item of docs/README.md is longer than 320 characters: split it into list items');
  assert.ok(readme.split('\n').length <= 150, 'docs/README.md is longer than 150 lines');
});
