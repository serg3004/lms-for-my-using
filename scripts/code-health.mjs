#!/usr/bin/env node
// Stage 28.29.1: a "ratchet" for code size. New code keeps to the rules; old code that already breaks them is listed once
// in scripts/code-health-baseline.json and may only get smaller. Modes: (none) check for CI, --update tighten after a
// clean-up (never adds or loosens), --init write from scratch, --report print a Markdown report.
import { createRequire } from 'node:module';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const baselinePath = join(root, 'scripts', 'code-health-baseline.json');

export const RULES = { lines: 300, fnLines: 60, complexity: 15, params: 5, nesting: 4 };
export const METRICS = Object.keys(RULES);
const LABELS = {
  lines: 'file longer than',
  fnLines: 'function longer than',
  complexity: 'function with more branches than',
  params: 'function with more parameters than',
  nesting: 'nesting deeper than',
};

/** Folders that hold application code; tests, generated files and translation data are not measured. */
export const SCOPE = ['apps/web/src', 'apps/api/src', 'apps/api/scripts', 'apps/e2e/fixtures', 'packages/shared/src', 'scripts'];
const EXTENSIONS = new Set(['.ts', '.tsx', '.mjs']);
const SKIP_DIR = new Set(['node_modules', 'dist', 'build', 'coverage', 'generated', 'migrations', 'i18n', 'archive']);
const SKIP_FILE = /(\.(spec|test|stories)\.[cm]?[jt]sx?$|\.d\.ts$)/;

const requireFromWeb = createRequire(join(root, 'apps', 'web', 'package.json'));

function loadTypeScript() {
  try {
    return requireFromWeb('typescript');
  } catch {
    console.error('code-health: the "typescript" package is not installed (run pnpm install first).');
    process.exit(2);
  }
}

export function listFiles(base = root) {
  const found = [];
  const walk = (directory) => {
    for (const name of readdirSync(directory)) {
      const full = join(directory, name);
      const info = statSync(full);
      if (info.isDirectory()) {
        if (!SKIP_DIR.has(name)) walk(full);
      } else if (EXTENSIONS.has(name.slice(name.lastIndexOf('.'))) && !SKIP_FILE.test(name)) {
        found.push(relative(base, full).split(sep).join('/'));
      }
    }
  };
  for (const scope of SCOPE) {
    const directory = join(base, scope);
    if (existsSync(directory)) walk(directory);
  }
  return [...new Set(found)].sort();
}

function isFunctionNode(ts, node) {
  return ts.isFunctionDeclaration(node) || ts.isFunctionExpression(node) || ts.isArrowFunction(node)
    || ts.isMethodDeclaration(node) || ts.isConstructorDeclaration(node) || ts.isGetAccessorDeclaration(node) || ts.isSetAccessorDeclaration(node);
}

function branchWeight(ts, node) {
  if (ts.isIfStatement(node) || ts.isConditionalExpression(node) || ts.isForStatement(node) || ts.isForInStatement(node)
    || ts.isForOfStatement(node) || ts.isWhileStatement(node) || ts.isDoStatement(node) || ts.isCatchClause(node) || ts.isCaseClause(node)) return 1;
  if (ts.isBinaryExpression(node)) {
    const kind = node.operatorToken.kind;
    if (kind === ts.SyntaxKind.AmpersandAmpersandToken || kind === ts.SyntaxKind.BarBarToken || kind === ts.SyntaxKind.QuestionQuestionToken) return 1;
  }
  return 0;
}

function opensNesting(ts, node) {
  return ts.isIfStatement(node) || ts.isForStatement(node) || ts.isForInStatement(node) || ts.isForOfStatement(node)
    || ts.isWhileStatement(node) || ts.isDoStatement(node) || ts.isSwitchStatement(node) || ts.isTryStatement(node);
}

/** The metrics of one file: its length and the worst function in it for every rule. */
export function measureSource(ts, fileName, text) {
  const kind = fileName.endsWith('x') && !fileName.endsWith('.mjs') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const source = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true, fileName.endsWith('.mjs') ? ts.ScriptKind.JS : kind);
  const lines = text.length === 0 ? 0 : text.replace(/\n$/, '').split('\n').length;
  const worst = { fnLines: 0, complexity: 0, params: 0, nesting: 0 };
  const lineOf = (position) => source.getLineAndCharacterOfPosition(position).line;

  function visitFunction(fn) {
    const span = lineOf(fn.getEnd()) - lineOf(fn.getStart(source)) + 1;
    const parameters = fn.parameters.filter((parameter) => !(ts.isIdentifier(parameter.name) && parameter.name.text === 'this')).length;
    let complexity = 1;
    let deepest = 0;
    const walk = (node, depth) => {
      if (node !== fn && isFunctionNode(ts, node)) {
        visitFunction(node);
        return;
      }
      complexity += branchWeight(ts, node);
      const here = opensNesting(ts, node) && !(ts.isIfStatement(node) && ts.isIfStatement(node.parent) && node.parent.elseStatement === node) ? depth + 1 : depth;
      if (here > deepest) deepest = here;
      ts.forEachChild(node, (child) => walk(child, here));
    };
    ts.forEachChild(fn, (child) => walk(child, 0));
    worst.fnLines = Math.max(worst.fnLines, span);
    worst.complexity = Math.max(worst.complexity, complexity);
    worst.params = Math.max(worst.params, parameters);
    worst.nesting = Math.max(worst.nesting, deepest);
  }

  const scan = (node) => {
    if (isFunctionNode(ts, node)) visitFunction(node);
    else ts.forEachChild(node, scan);
  };
  scan(source);
  return { lines, ...worst };
}

/** Lines that carry no meaning on their own and must not make two blocks look alike. */
const TRIVIAL_LINE = /^(?:[)}\]]+[;,]?|\)\s*=>\s*\{|\{|\(|\[|else\s*\{|\}\s*else\s*\{|return;?|break;?|continue;?|<\/?>|\/>|\);?)$/;
export const DUPLICATE_WINDOW = 10;

function isMeaningless(line) {
  return line === '' || line.startsWith('//') || line.startsWith('*') || line.startsWith('/*') || line.startsWith('import ')
    || line.startsWith('} from ') || TRIVIAL_LINE.test(line);
}

function meaningfulLines(text) {
  return text.split('\n').map((raw) => raw.trim().replace(/\s+/g, ' ')).filter((line) => !isMeaningless(line));
}

function collectWindows(perFile) {
  const seen = new Map();
  for (const [file, lines] of perFile) {
    for (let start = 0; start + DUPLICATE_WINDOW <= lines.length; start += 1) {
      const key = lines.slice(start, start + DUPLICATE_WINDOW).join('\n');
      const places = seen.get(key);
      if (places) places.push([file, start]);
      else seen.set(key, [[file, start]]);
    }
  }
  return seen;
}

/** Repeated code: every line that sits inside a run of DUPLICATE_WINDOW meaningful lines that appears at least twice. */
export function measureDuplicates(texts) {
  const perFile = Object.entries(texts).map(([file, text]) => [file, meaningfulLines(text)]);
  const marked = new Map(perFile.map(([file]) => [file, new Set()]));
  for (const places of collectWindows(perFile).values()) {
    if (places.length < 2) continue;
    for (const [file, start] of places) {
      for (let offset = 0; offset < DUPLICATE_WINDOW; offset += 1) marked.get(file).add(start + offset);
    }
  }
  let duplicated = 0;
  for (const set of marked.values()) duplicated += set.size;
  return { duplicatedLines: duplicated, significantLines: perFile.reduce((sum, [, lines]) => sum + lines.length, 0) };
}

export function measureAll(files, base = root) {
  const ts = loadTypeScript();
  const result = {};
  for (const file of files) result[file] = measureSource(ts, file, readFileSync(join(base, file), 'utf8'));
  return result;
}

/** What a file may have: the rule, or its recorded old value when that is higher. */
function allowed(baselineEntry, metric) {
  return Math.max(RULES[metric], baselineEntry?.[metric] ?? 0);
}

export function findViolations(measured, baseline) {
  const problems = [];
  for (const [file, values] of Object.entries(measured)) {
    for (const metric of METRICS) {
      const limit = allowed(baseline[file], metric);
      if (values[metric] > limit) problems.push({ file, metric, value: values[metric], limit, isNew: !baseline[file]?.[metric] });
    }
  }
  return problems;
}

/** Entries that only list the metrics that are over the rule. */
export function buildBaseline(measured, previous = null) {
  const files = {};
  for (const [file, values] of Object.entries(measured)) {
    const entry = {};
    for (const metric of METRICS) {
      if (values[metric] <= RULES[metric]) continue;
      if (previous) {
        const old = previous[file]?.[metric];
        if (old === undefined) continue; // --update never adds an entry
        entry[metric] = Math.min(old, values[metric]);
      } else {
        entry[metric] = values[metric];
      }
    }
    if (Object.keys(entry).length > 0) files[file] = entry;
  }
  return files;
}

function readBaselineFile() {
  if (!existsSync(baselinePath)) return { files: {}, duplicatedLines: Number.POSITIVE_INFINITY };
  const data = JSON.parse(readFileSync(baselinePath, 'utf8'));
  return { files: data.files ?? {}, duplicatedLines: data.duplicates?.lines ?? Number.POSITIVE_INFINITY };
}

function writeBaseline(files, duplicatedLines) {
  const lines = Object.keys(files).sort().map((file) => `    ${JSON.stringify(file)}: ${JSON.stringify(files[file])}`);
  const text = `{\n  "rules": ${JSON.stringify(RULES)},\n  "duplicates": ${JSON.stringify({ lines: duplicatedLines, window: DUPLICATE_WINDOW })},\n  "files": {\n${lines.join(',\n')}\n  }\n}\n`;
  writeFileSync(baselinePath, text);
}

function readTexts(files) {
  return Object.fromEntries(files.map((file) => [file, readFileSync(join(root, file), 'utf8')]));
}

export function summarise(measured, baseline) {
  const broken = Object.entries(measured).filter(([, values]) => METRICS.some((metric) => values[metric] > RULES[metric]));
  const count = (metric) => Object.values(measured).filter((values) => values[metric] > RULES[metric]).length;
  return {
    files: Object.keys(measured).length,
    brokenFiles: broken.length,
    byMetric: Object.fromEntries(METRICS.map((metric) => [metric, count(metric)])),
    totalLines: Object.values(measured).reduce((sum, values) => sum + values.lines, 0),
    baselineFiles: Object.keys(baseline).length,
  };
}

function report(measured, baseline, duplicates) {
  const sum = summarise(measured, baseline);
  const worst = Object.entries(measured).sort((left, right) => right[1].lines - left[1].lines).slice(0, 15);
  const rows = worst.map(([file, values]) => `| \`${file}\` | ${values.lines} | ${values.fnLines} | ${values.complexity} | ${values.params} | ${values.nesting} |`);
  return [
    '# Состояние кода (собирается скриптом `pnpm code-health:report`)',
    '',
    `Правила: файл не длиннее ${RULES.lines} строк; функция не длиннее ${RULES.fnLines}; не больше ${RULES.complexity} ветвлений; не больше ${RULES.params} параметров; вложенность не глубже ${RULES.nesting}.`,
    `Проверено файлов: ${sum.files}, строк кода: ${sum.totalLines}. Нарушают правила: ${sum.brokenFiles} (в списке старых нарушений ${sum.baselineFiles}).`,
    `Повторяющийся код: ${duplicates.duplicatedLines} строк из ${duplicates.significantLines} значимых (${(duplicates.duplicatedLines * 100 / duplicates.significantLines).toFixed(2)} %); считаются одинаковые куски не короче ${DUPLICATE_WINDOW} значимых строк.`,
    `Файлов длиннее ${RULES.lines}: ${sum.byMetric.lines}; с функцией длиннее ${RULES.fnLines}: ${sum.byMetric.fnLines}; со сложной функцией: ${sum.byMetric.complexity}; с длинным списком параметров: ${sum.byMetric.params}; с глубокой вложенностью: ${sum.byMetric.nesting}.`,
    '',
    '| Самые длинные файлы | Строк | Длиннейшая функция | Ветвлений | Параметров | Вложенность |',
    '|---|---|---|---|---|---|',
    ...rows,
    '',
  ].join('\n');
}

function printProblems(problems, duplicates, recordedDuplicates) {
  console.error('code-health: the code grew past the rules or past its recorded old size:\n');
  for (const problem of problems) {
    const reason = problem.isNew ? `${LABELS[problem.metric]} ${RULES[problem.metric]}` : `bigger than the recorded ${problem.limit}`;
    console.error(`  ${problem.file}: ${problem.metric} = ${problem.value} (${reason})`);
  }
  if (duplicates.duplicatedLines > recordedDuplicates) {
    console.error(`  repeated code: ${duplicates.duplicatedLines} lines (recorded ${recordedDuplicates}). Move the same ${DUPLICATE_WINDOW}+ lines into one shared function or component.`);
  }
  console.error('\nSplit the code instead of growing it. After a clean-up of an old file run: pnpm code-health:update');
}

function countTightenable(measured, baseline) {
  return Object.entries(baseline).filter(([file, entry]) => !measured[file]
    || METRICS.some((metric) => entry[metric] !== undefined && (measured[file][metric] ?? 0) < entry[metric])).length;
}

function runCheck(measured, baseline, duplicates, recordedDuplicates) {
  const problems = findViolations(measured, baseline);
  if (problems.length > 0 || duplicates.duplicatedLines > recordedDuplicates) {
    printProblems(problems, duplicates, recordedDuplicates);
    process.exit(1);
  }
  const sum = summarise(measured, baseline);
  const percent = (duplicates.duplicatedLines * 100 / duplicates.significantLines).toFixed(2);
  console.log(`code-health: OK. ${sum.files} files, ${sum.totalLines} lines; ${sum.brokenFiles} old files still break the rules and none grew; ${duplicates.duplicatedLines} repeated lines (${percent} %).`);
  const tighter = countTightenable(measured, baseline) + (duplicates.duplicatedLines < recordedDuplicates ? 1 : 0);
  if (tighter > 0) console.log(`code-health: ${tighter} baseline entr${tighter === 1 ? 'y' : 'ies'} can be tightened: run pnpm code-health:update`);
}

function runWrite(mode, measured, baseline, duplicates, recordedDuplicates) {
  const isInit = mode === '--init';
  const next = buildBaseline(measured, isInit ? null : baseline);
  const repeated = isInit ? duplicates.duplicatedLines : Math.min(recordedDuplicates, duplicates.duplicatedLines);
  writeBaseline(next, repeated);
  console.log(`code-health: baseline now lists ${Object.keys(next).length} files (was ${Object.keys(baseline).length}) and ${repeated} repeated lines.`);
}

function main() {
  const mode = process.argv[2] ?? '--check';
  const files = listFiles();
  const measured = measureAll(files);
  const duplicates = measureDuplicates(readTexts(files));
  const { files: baseline, duplicatedLines } = readBaselineFile();
  if (mode === '--init' || mode === '--update') runWrite(mode, measured, baseline, duplicates, duplicatedLines);
  else if (mode === '--report') process.stdout.write(report(measured, baseline, duplicates));
  else runCheck(measured, baseline, duplicates, duplicatedLines);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
