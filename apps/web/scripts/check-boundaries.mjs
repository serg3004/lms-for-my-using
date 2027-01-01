// The parts of the site and who may use whom (docs/architecture/adr/ADR_WEB_BOUNDARIES.md):
//   shared   → only shared (and i18n)
//   features → features and shared
//   app      → anything
// and no file may depend on itself through other files.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const rank = { i18n: 0, shared: 0, features: 1, app: 2 };

export function sourceFiles(directory) {
  return readdirSync(directory).flatMap((name) => {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.spec\.tsx?$|\.d\.ts$/.test(name) ? [path] : [];
  });
}

const reference = /^\s*(?:import|export)\s+(type\s+)?(?:[\w*{}\s,]+?from\s+)?'(\.[^']+)'|import\(\s*'(\.[^']+)'/gm;

function target(files, from, specifier) {
  const path = resolve(dirname(from), specifier);
  const candidates = [path.replace(/\.js$/, '.ts'), path.replace(/\.jsx?$/, '.tsx'), `${path}.ts`, `${path}.tsx`, join(path, 'index.ts')];
  return candidates.find((candidate) => files.has(candidate));
}

/** What every file refers to; `loaded` are the references that exist when the app runs (not type-only, not lazy). */
export function references(root, sources) {
  const files = new Set(sources.keys());
  return new Map([...sources].map(([file, source]) => {
    const all = [];
    const loaded = [];
    for (const match of source.matchAll(reference)) {
      const found = target(files, file, match[2] ?? match[3]);
      if (!found) continue;
      all.push(found);
      if (match[2] && !match[1]) loaded.push(found);
    }
    return [file, { all, loaded }];
  }));
}

export function wrongDirection(root, graph) {
  const layer = (file) => relative(root, file).split(sep)[0];
  return [...graph].flatMap(([file, { all }]) => all
    .filter((used) => rank[layer(file)] !== undefined && rank[layer(used)] > rank[layer(file)])
    .map((used) => `${relative(root, file)} → ${relative(root, used)}`));
}

export function cycles(root, graph) {
  const state = new Map();
  const path = [];
  const found = [];
  const visit = (file) => {
    state.set(file, 'open');
    path.push(file);
    for (const used of graph.get(file).loaded) {
      if (state.get(used) === 'open') found.push([...path.slice(path.indexOf(used)), used].map((step) => relative(root, step)).join(' → '));
      else if (!state.has(used)) visit(used);
    }
    path.pop();
    state.set(file, 'done');
  };
  for (const file of graph.keys()) if (!state.has(file)) visit(file);
  return found;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL('../src', import.meta.url));
  const graph = references(root, new Map(sourceFiles(root).map((file) => [file, readFileSync(file, 'utf8')])));
  const problems = [
    ...wrongDirection(root, graph).map((text) => `wrong direction: ${text}`),
    ...cycles(root, graph).map((text) => `cycle: ${text}`),
  ];
  if (problems.length > 0) {
    console.error(problems.join('\n'));
    process.exit(1);
  }
  console.log(`Web boundaries: ${graph.size} files, no wrong directions and no cycles.`);
}
