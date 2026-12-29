import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterAll, describe, expect, it } from 'vitest';

import { blockOf, classesOf, KEEP_ORDER, mentionedBlocks, readModule, splitStyles } from './split-styles';

const root = mkdtempSync(join(tmpdir(), 'split-styles-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

function write(files: Record<string, string>) {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), text);
  }
}

describe('splitting the shared styles by screen', () => {
  it('reads the block and the required classes of a selector', () => {
    expect(blockOf('an-tile__value')).toBe('an-tile');
    expect(blockOf('hd-kpi--bad')).toBe('hd-kpi');
    expect(classesOf('.og-page .admin-topbar:not(.is-hidden) > a[href$=".pdf"]:hover')).toEqual(['og-page', 'admin-topbar']);
    expect(classesOf(':is(.au-page, .sx-page) .ac-card')).toEqual(['ac-card']);
  });

  it('reads class names from strings and templates, not from comments, and knows built names', () => {
    const module = readModule(`// don't count 'commented'\nimport type { T } from './types';\nimport { a } from './a';\nconst x = <p title="it's" className={cx('an-tile__value', \`rp-\${tone}\`)}>Can't</p>;`);
    expect(module.imports).toEqual(['./a']);
    expect(mentionedBlocks(module.names, ['an-tile', 'rp-note', 'commented', 'other'])).toEqual(['an-tile', 'rp-note']);
  });

  it('keeps the first screen in the entry stylesheet and moves the rest to the modules that use it', () => {
    write({
      'styles/index.css': "@layer tokens, features;\n@import url('./tokens.css') layer(tokens);\n@import url('./page.css') layer(features);\n",
      'styles/tokens.css': ':root { --a: 1px; }',
      'styles/page.css': [
        '.shell { margin: 0; }',
        '@media (max-width: 600px) { .report, .shell b { padding: 0; } }',
        '.report__cell { color: red; }',
        '.nobody { color: blue; }',
      ].join('\n'),
      'main.tsx': "import { Shell } from './Shell';\nvoid import('./Report');",
      'Shell.tsx': 'export const Shell = () => <div className="shell" />;',
      'Report.tsx': 'export default () => <div className="report report__cell" />;',
    });
    const { indexCss, parts, groupOf } = splitStyles(root);

    expect(indexCss).toContain("@import url('./tokens.css') layer(tokens);");
    expect(indexCss).toContain('.shell { margin: 0; }');
    expect(indexCss).toContain('.shell b');
    expect(indexCss).toContain('.nobody');
    expect(indexCss).not.toContain('.report');
    expect([...groupOf.keys()]).toEqual(['report']);
    const report = parts.get('report')!;
    expect(report).toMatch(/@layer features \{\s*@media \(max-width: 600px\) \{\s*\.report \{/);
    expect(report).toContain('.report__cell { color: red; }');
  });

  it('keeps the blocks of one line of KEEP_ORDER together, in the order of the stylesheet', () => {
    write({
      'styles/page.css': '.lr-tools > * { max-width: 100%; }\n.lr-search { max-width: 260px; }',
      'main.tsx': "void import('./Report');\nvoid import('./Search');",
      'Report.tsx': 'export default () => <div className="lr-tools" />;',
      'Search.tsx': 'export default () => <div className="lr-search" />;',
    });
    const { parts, groupOf } = splitStyles(root);

    expect(groupOf.get('lr-search')).toBe(groupOf.get('lr-tools'));
    expect([...parts.values()].join()).toMatch(/\.lr-tools[\s\S]*\.lr-search/);
  });

  it('lists in KEEP_ORDER only blocks that the application still has', () => {
    const { indexCss, parts } = splitStyles(fileURLToPath(new URL('../src', import.meta.url)));
    const css = `${indexCss}\n${[...parts.values()].join('\n')}`;
    const known = new Set([...css.matchAll(/\.([A-Za-z][\w-]*)/g)].map((match) => blockOf(match[1]!)));

    expect(KEEP_ORDER.flat().filter((block) => !known.has(block))).toEqual([]);
  });
});
