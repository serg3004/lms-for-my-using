/**
 * The shared stylesheets are written as before (`src/styles/*.css`, listed in `index.css`), but a screen loads only what it shows.
 *
 * Every rule belongs to a block: the class name before `__` or `--` (`.an-tile__value` → `an-tile`). A block that no module of the
 * first screen mentions is taken out of `index.css` and imported by every module that does mention it, so Vite puts it into the
 * chunk of the screens that use it. A rule is never dropped: a block that no module mentions stays in `index.css`.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

import postcss, { type AtRule, type Container, type Root, type Rule } from 'postcss';
import ts from 'typescript';
import type { Plugin } from 'vite';

const VIRTUAL = 'virtual:block-styles/';
/** Files whose rules are the foundation of every screen: they are never split. */
const WHOLE = new Set(['tokens.css', 'global.css']);
const IMPORT_LINE = /@import url\('\.\/([^']+)'\) layer\((\w+)\);/g;

/**
 * Blocks whose rules meet on one element with the same specificity, so that the later rule wins only because it is later.
 * Each line travels as one file (or stays on the first screen if one of its blocks is there), which keeps the order.
 */
export const KEEP_ORDER: string[][] = [
  ['hd-page', 'hd-card', 'hd-kpi', 'hd-tile', 'hd-depts', 'dept-cell', 'lr-person', 'as-pick', 'og-add'],
  ['lr-page', 'people-users', 'as-page'],
  ['an-card', 'an-edit', 'an-filters', 'an-toolbar', 'an-progress', 'an-icon', 'is-danger', 'gm-mapcard', 'gm-side'],
  ['as-seg', 'lk-tabs', 'pf-seg'],
  ['rp-note', 'og-muted', 'lk-contrast'],
  ['lr-input', 'an-field', 'import-t', 'ds-lbl', 'ds-fld'],
  ['checklist-create-button', 'admin-session-actions', 'lm-empty', 'lr-mc', 'as-views', 'ac-role', 'lr-cb'],
  ['ds-msg', 'an-lead'], ['an-hint', 'an-ok'], ['og-body', 'og-flow'], ['og-pad', 'og-people'], ['lr-field', 'rolec'],
  ['lr-tools', 'lr-search'], ['lr-iconbtn', 'is-on'], ['pp-card', 'pp-head'], ['hm-muted', 'nt-hint'], ['tf-step', 'login-form'],
  ['admin-dialog', 'admin-user-dialog'], ['admin-drag', 'scale-level'], ['pp-page', 'admin-header-actions'],
];

export const blockOf = (name: string) => name.split(/__|--/)[0]!;

/** The class names a selector needs: those inside `:not()`, `:is()`, `:where()` and `:has()` are not required. */
export function classesOf(selector: string): string[] {
  let text = selector.replace(/\[[^\]]*\]/g, '');
  for (let previous = ''; previous !== text;) { previous = text; text = text.replace(/:(?:not|is|where|has)\([^()]*\)/g, ''); }
  return [...text.matchAll(/\.(-?[A-Za-z_][\w-]*)/g)].map((match) => match[1]!);
}

interface Module { names: Set<string>; imports: string[] }

/** The words of the string literals of a module (the class names it can put on the page) and what it imports without `import()`. */
export function readModule(code: string): Module {
  const names = new Set<string>(), imports: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      const typeOnly = ts.isImportDeclaration(node) ? node.importClause?.phaseModifier === ts.SyntaxKind.TypeKeyword : node.isTypeOnly;
      if (!typeOnly && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) imports.push(node.moduleSpecifier.text);
      return;
    }
    if (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddleOrTemplateTail(node)) {
      for (const word of node.text.match(/[A-Za-z_][\w-]*/g) ?? []) names.add(word);
    }
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile('module.tsx', code, ts.ScriptTarget.Latest, false, ts.ScriptKind.TSX));
  return { names, imports };
}

/** `an-tile` is mentioned by `an-tile`, `an-tile__value`, `an-tile--big` and by a built name such as `an-${kind}`. */
export function mentionedBlocks(names: Set<string>, blocks: Iterable<string>): string[] {
  const exact = new Set([...names].map(blockOf)), prefixes = [...names].filter((name) => /[A-Za-z0-9]-$/.test(name) && !name.endsWith('--'));
  return [...blocks].filter((block) => exact.has(block) || prefixes.some((prefix) => block.startsWith(prefix)));
}

const sourceFiles = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const path = join(dir, entry.name);
  if (entry.isDirectory()) return sourceFiles(path);
  return /\.tsx?$/.test(entry.name) && !/\.(spec|test)\.|\.d\.ts$/.test(entry.name) ? [path] : [];
});

/** The modules that run before any screen is chosen: what `main.tsx` imports without `import()`. */
function firstScreen(entry: string, modules: Map<string, Module>): Set<string> {
  const seen = new Set<string>(), queue = [entry];
  while (queue.length) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    for (const specifier of modules.get(file)!.imports.filter((path) => path.startsWith('.'))) {
      const base = resolve(dirname(file), specifier.replace(/\.js$/, ''));
      const found = [`${base}.tsx`, `${base}.ts`, join(base, 'index.tsx'), join(base, 'index.ts')].find((path) => modules.has(path));
      if (found) queue.push(found);
    }
  }
  return seen;
}

/** Blocks used by exactly the same modules, and the lines of `KEEP_ORDER`, travel together: their rules keep their order. */
function groupBlocks(moved: Set<string>, modules: Map<string, Module>): Map<string, string> {
  const users = new Map<string, string[]>();
  for (const [path, module] of modules) for (const block of mentionedBlocks(module.names, moved)) users.set(block, [...(users.get(block) ?? []), path]);
  const groups = new Map<string, string>(), groupOf = new Map<string, string>();
  for (const block of [...users.keys()].sort()) {
    const key = users.get(block)!.join('|');
    if (!groups.has(key)) groups.set(key, block);
    groupOf.set(block, groups.get(key)!);
  }
  for (const line of KEEP_ORDER) {
    const joined = new Set(line.flatMap((block) => groupOf.get(block) ?? []));
    const [target] = joined;
    for (const [block, group] of groupOf) if (joined.has(group)) groupOf.set(block, target!);
  }
  return groupOf;
}

interface Split { indexCss: string; parts: Map<string, string>; groupOf: Map<string, string> }

/** The at-rules around a rule, outermost first, so that a moved rule keeps its media and container conditions. */
function conditions(rule: Rule): string[] {
  const chain: string[] = [];
  for (let parent: Container | undefined = rule.parent as Container; parent?.type === 'atrule'; parent = parent.parent as Container | undefined) {
    const at = parent as unknown as AtRule;
    chain.unshift(`@${at.name} ${at.params}`);
  }
  return chain;
}

interface Piece { wrappers: string[]; css: string }

/** Neighbouring rules of one layer and condition share one wrapper. */
function joined(pieces: Piece[]): string {
  const out: { wrappers: string[]; rules: string[] }[] = [];
  for (const { wrappers, css } of pieces) {
    const last = out.at(-1);
    if (last && last.wrappers.join() === wrappers.join()) last.rules.push(css);
    else out.push({ wrappers, rules: [css] });
  }
  return out.map(({ wrappers, rules }) => wrappers.reduceRight((css, wrapper) => `${wrapper} {\n${css}\n}`, rules.join('\n'))).join('\n');
}

/** Takes the rules of the moved blocks out of one stylesheet and files them under their block. */
function takeBlocks(root: Root, layer: string, groupOf: Map<string, string>, parts: Map<string, Piece[]>) {
  root.walkRules((rule) => {
    if (rule.parent?.type === 'atrule' && /keyframes/.test((rule.parent as AtRule).name)) return;
    const kept: string[] = [], taken = new Map<string, string[]>();
    for (const selector of rule.selectors) {
      // The last block that is not on the first screen is the one whose presence makes the rule matter.
      const block = classesOf(selector).map(blockOf).filter((name) => groupOf.has(name)).at(-1);
      const group = block && groupOf.get(block)!;
      if (group) taken.set(group, [...(taken.get(group) ?? []), selector]);
      else kept.push(selector);
    }
    if (!taken.size) return;
    const wrappers = [`@layer ${layer}`, ...conditions(rule)];
    for (const [group, selectors] of taken) parts.set(group, [...(parts.get(group) ?? []), { wrappers, css: rule.clone({ selectors }).toString() }]);
    if (kept.length) rule.selectors = kept;
    else rule.remove();
  });
}

export function splitStyles(srcDir: string): Split {
  const stylesDir = join(srcDir, 'styles'), index = readFileSync(join(stylesDir, 'index.css'), 'utf8');
  const sheets = [...index.matchAll(IMPORT_LINE)].map(([, file, layer]) => ({ file: file!, layer: layer!, root: postcss.parse(readFileSync(join(stylesDir, file!), 'utf8')) }));
  const split = sheets.filter((sheet) => !WHOLE.has(sheet.file));
  const blocks = new Set<string>();
  for (const { root } of split) root.walkRules((rule) => { for (const selector of rule.selectors) for (const name of classesOf(selector)) blocks.add(blockOf(name)); });

  const modules = new Map(sourceFiles(srcDir).map((path) => [path, readModule(readFileSync(path, 'utf8'))]));
  const first = new Set([...firstScreen(join(srcDir, 'main.tsx'), modules)].flatMap((file) => mentionedBlocks(modules.get(file)!.names, blocks)));
  const later = new Set([...modules.values()].flatMap((module) => mentionedBlocks(module.names, blocks)));
  // A line of `KEEP_ORDER` with a block of the first screen stays there as a whole.
  for (const line of KEEP_ORDER) if (line.some((block) => first.has(block))) for (const block of line) first.add(block);
  const moved = new Set([...later].filter((block) => !first.has(block)));

  const groupOf = groupBlocks(moved, modules);
  const parts = new Map<string, Piece[]>();
  for (const { root, layer } of split) takeBlocks(root, layer, groupOf, parts);
  const head = index.slice(0, index.search(IMPORT_LINE));
  const body = sheets.map(({ file, layer, root }) => (WHOLE.has(file) ? `@import url('./${file}') layer(${layer});` : `@layer ${layer} {\n${root.toString()}\n}`));
  return { indexCss: `${head}${body.join('\n')}\n`, parts: new Map([...parts].map(([group, pieces]) => [group, joined(pieces)])), groupOf };
}

export function splitStylesPlugin(srcDir: string): Plugin {
  const stylesDir = join(srcDir, 'styles'), index = join(stylesDir, 'index.css');
  let split: Split | null = null;
  const current = () => (split ??= splitStyles(srcDir));
  return {
    name: 'split-styles',
    enforce: 'pre',
    buildStart() { split = null; },
    resolveId(id) { return id.startsWith(VIRTUAL) ? `\0${id}` : null; },
    load(id) {
      if (id.startsWith(`\0${VIRTUAL}`)) return current().parts.get(id.slice(VIRTUAL.length + 1, -'.css'.length)) ?? '';
      if (id.split('?')[0] !== index) return null;
      for (const file of readdirSync(stylesDir)) this.addWatchFile(join(stylesDir, file));
      return current().indexCss;
    },
    transform(code, id) {
      const path = id.split('?')[0]!;
      if (!path.startsWith(srcDir) || !/\.tsx?$/.test(path) || /\.(spec|test)\./.test(path)) return null;
      const { parts, groupOf } = current();
      const wanted = new Set(mentionedBlocks(readModule(code).names, groupOf.keys()).map((block) => groupOf.get(block)!));
      if (!wanted.size) return null;
      // Added at the end, so that line numbers stay; the order follows the order of the rules in the stylesheets.
      const own = [...parts.keys()].filter((group) => wanted.has(group));
      return { code: `${code}\n${own.map((group) => `import '${VIRTUAL}${group}.css';`).join('\n')}\n`, map: null };
    },
    handleHotUpdate({ file }) { if (file.startsWith(stylesDir)) split = null; },
  };
}
