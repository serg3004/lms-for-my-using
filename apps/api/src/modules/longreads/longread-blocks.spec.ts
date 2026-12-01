import { isKnownBlockType, validateBlockContent } from './longread-blocks.js';
import { remapContentIds } from './longreads.service.js';

const ok = (type: string, content: unknown, blockId?: string) => validateBlockContent(type, content, blockId);

describe('longread block registry (PR 381)', () => {
  it('accepts a paragraph with formatted runs and safe links', () => {
    const result = ok('paragraph', { runs: [{ text: 'Hi ', bold: true }, { text: 'site', href: 'https://example.com/a' }, { text: 'jump', href: '#ch-1' }] });
    expect(result).toMatchObject({ ok: true, known: true });
  });

  it.each(['javascript:alert(1)', 'data:text/html,x', 'vbscript:x', ' https://a.b'])('rejects unsafe href %s', (href) => {
    expect(ok('paragraph', { runs: [{ text: 'x', href }] }).ok).toBe(false);
  });

  it('limits heading level and rejects a list level jump', () => {
    expect(ok('heading', { level: 4, runs: [{ text: 'x' }] }).ok).toBe(false);
    expect(ok('list', { ordered: false, items: [{ level: 1, runs: [{ text: 'a' }] }, { level: 3, runs: [{ text: 'b' }] }] }).ok).toBe(false);
    expect(ok('list', { ordered: true, items: [{ level: 1, runs: [{ text: 'a' }] }, { level: 2, runs: [{ text: 'b' }] }] }).ok).toBe(true);
  });

  it('rejects unknown keys of a known block and non-object content', () => {
    expect(ok('divider', { evil: true }).ok).toBe(false);
    expect(ok('paragraph', 'text').ok).toBe(false);
    expect(ok('paragraph', [])).toMatchObject({ ok: false });
  });

  it('rejects active HTML fields while treating code/markup only as inert text data', () => {
    expect(ok('paragraph', { html: '<script>alert(1)</script>', runs: [] }).ok).toBe(false);
    expect(ok('paragraph', { runs: [{ text: 'Hi', onerror: 'alert(1)' }] }).ok).toBe(false);
    expect(ok('code', { language: 'html', code: '<script>alert(1)</script>' })).toMatchObject({ ok: true, content: { code: '<script>alert(1)</script>' } });
    expect(ok('list', { items: [{ level: 1, runs: [] }, { level: 2, runs: [] }, { level: 3, runs: [] }, { level: 4, runs: [] }] }).ok).toBe(false);
  });

  it('keeps blocks of an unknown type as they are, but caps their size', () => {
    expect(isKnownBlockType('future_widget')).toBe(false);
    expect(ok('future_widget', { a: 1 })).toEqual({ ok: true, content: { a: 1 }, known: false });
    expect(ok('future_widget', { blob: 'x'.repeat(100_001) }).ok).toBe(false);
  });
});

describe('remapContentIds', () => {
  it('gives every uuid id a new value consistently and leaves other fields alone', () => {
    const id = '11111111-1111-4111-8111-111111111111';
    const content = { id, title: 'T', items: [{ id, text: 'a' }, { id: 'not-a-uuid', n: 1 }] };
    const copy = remapContentIds(content) as typeof content;
    expect(copy.id).not.toBe(id);
    expect(copy.items[0]!.id).toBe(copy.id);
    expect(copy.items[1]!.id).toBe('not-a-uuid');
    expect(copy.title).toBe('T');
    expect(content.id).toBe(id);
  });
});

describe('composite blocks (PR 384)', () => {
  const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const text = (n: number, value = 't') => ({ id: id(n), type: 'paragraph', schemaVersion: 1, content: { runs: [{ text: value }] } });
  const cell = (value = '', extra: object = {}) => ({ runs: value ? [{ text: value }] : [], ...extra });
  const table = (rows: object[][], extra: object = {}) => ({ columns: rows[0]!.length, rows: rows.map((cells) => ({ cells })), ...extra });

  it('accepts a table, applies defaults and keeps text of merged cells in the origin cell', () => {
    const result = ok('table', table([[cell('a', { colSpan: 2 }), cell('', { covered: true })], [cell('c'), cell('d')]], { headerRow: true, widths: [30, 70] }));
    expect(result).toMatchObject({ ok: true, known: true });
    expect((result as { content: { rows: { cells: { rowSpan: number }[] }[] } }).content.rows[1]!.cells[0]!.rowSpan).toBe(1);
  });

  it.each([
    ['ragged rows', table([[cell(), cell()], [cell()]]), 'Every row'],
    ['text inside a covered cell', table([[cell('a', { colSpan: 2 }), cell('lost', { covered: true })]]), 'must be empty'],
    ['span that is not marked covered', table([[cell('a', { colSpan: 2 }), cell('b')]]), 'must be marked covered'],
    ['covered cell outside any merge', table([[cell('a'), cell('', { covered: true })]]), 'not inside a merged cell'],
    ['span outside the table', table([[cell('a', { colSpan: 3 }), cell()]]), 'does not fit'],
    ['overlapping merges', table([[cell('a', { colSpan: 2, rowSpan: 2 }), cell('', { covered: true })], [cell('', { covered: true }), cell('', { covered: true })], [cell('b', { colSpan: 2, rowSpan: 2 }), cell('', { covered: true })]]), 'does not fit'],
    ['widths of wrong length', table([[cell(), cell()]], { widths: [100] }), 'one value per column'],
  ])('rejects %s', (_name, content, message) => {
    const result = ok('table', content);
    expect(result.ok).toBe(false);
    expect((result as { message: string }).message).toContain(message);
  });

  it('accepts tabs, accordion and columns with nested blocks, and tabs/accordion share one shape', () => {
    const items = { items: [{ id: id(1), title: 'One', blocks: [text(2)] }, { id: id(3), title: 'Two', blocks: [text(4, 'x')] }] };
    expect(ok('tabs', items)).toMatchObject({ ok: true });
    expect(ok('accordion', items)).toMatchObject({ ok: true });
    expect(ok('columns', { count: 2, columns: [{ id: id(5), blocks: [text(6)] }, { id: id(7), blocks: [] }] })).toMatchObject({ ok: true });
    expect(ok('columns', { count: 3, columns: [{ id: id(5), blocks: [] }, { id: id(7), blocks: [] }] }).ok).toBe(false);
    expect(ok('tabs', { items: [] }).ok).toBe(false);
  });

  it('rejects duplicate ids, a block that contains itself and non-nestable or invalid children', () => {
    const dup = ok('tabs', { items: [{ id: id(1), title: 'A', blocks: [text(2)] }, { id: id(3), title: 'B', blocks: [text(2)] }] });
    expect(dup).toMatchObject({ ok: false });
    expect((dup as { message: string }).message).toContain('duplicate id');
    const self = ok('tabs', { items: [{ id: id(1), title: 'A', blocks: [text(9)] }] }, id(9));
    expect((self as { message: string }).message).toContain('cannot contain itself');
    expect(ok('tabs', { items: [{ id: id(1), title: 'A', blocks: [{ ...text(2), type: 'future_widget' }] }] }).ok).toBe(false);
    expect(ok('tabs', { items: [{ id: id(1), title: 'A', blocks: [{ ...text(2), content: { runs: [{ text: 'x', href: 'javascript:1' }] } }] }] }).ok).toBe(false);
  });

  it('limits nesting to 3 levels', () => {
    const level = (n: number, inner: object[]) => ({ id: id(n), type: 'tabs', schemaVersion: 1, content: { items: [{ id: id(n + 50), title: 'T', blocks: inner }] } });
    const four = { items: [{ id: id(100), title: 'T', blocks: [level(1, [level(2, [level(3, [text(4)])])])] }] };
    const three = { items: [{ id: id(100), title: 'T', blocks: [level(1, [level(2, [text(3)])])] }] };
    expect(ok('tabs', three)).toMatchObject({ ok: true });
    const result = ok('tabs', four);
    expect(result.ok).toBe(false);
    expect((result as { message: string }).message).toContain('limited to 3');
  });
});

describe('longread text styles and rich captions (PR 430)', () => {
  it('accepts colour, one of the four sizes and capitals on a run', () => {
    expect(ok('paragraph', { runs: [{ text: 'x', color: '#B91C1C', size: 20, uppercase: true, bold: true }] }).ok).toBe(true);
  });
  it.each([{ color: 'red' }, { color: '#12345' }, { color: 'url(javascript:1)' }, { size: 99 }, { size: '20' }, { uppercase: 'yes' }])('rejects unsupported style %j', (style) => {
    expect(ok('paragraph', { runs: [{ text: 'x', ...style }] }).ok).toBe(false);
  });
  it('applies the same styles to list items and table cells', () => {
    expect(ok('list', { ordered: false, items: [{ level: 1, runs: [{ text: 'a', size: 14 }] }] }).ok).toBe(true);
    expect(ok('list', { ordered: false, items: [{ level: 1, runs: [{ text: 'a', size: 15 }] }] }).ok).toBe(false);
    expect(ok('table', { columns: 1, rows: [{ cells: [{ runs: [{ text: 'a', color: '#166534' }] }] }] }).ok).toBe(true);
  });
  it('stores the alignment of text blocks (PR 439): three values, old blocks unchanged, table cells and others rejected', () => {
    for (const align of ['center', 'right', 'justify']) {
      expect(ok('paragraph', { runs: [{ text: 'x' }], align }).ok).toBe(true);
      expect(ok('heading', { level: 2, runs: [], align }).ok).toBe(true);
      expect(ok('quote', { runs: [], align }).ok).toBe(true);
      expect(ok('note', { runs: [], align }).ok).toBe(true);
      expect(ok('list', { ordered: false, items: [{ level: 1, runs: [] }], align }).ok).toBe(true);
    }
    expect(ok('paragraph', { runs: [{ text: 'old' }] }).ok).toBe(true);
    for (const align of ['left', 'start', 'CENTER', 'center; color:red', 1, null]) expect(ok('paragraph', { runs: [], align }).ok).toBe(false);
    expect(ok('table', { columns: 1, rows: [{ cells: [{ runs: [{ text: 'a' }], align: 'center' }] }] }).ok).toBe(false);
    expect(ok('columns', { count: 2, columns: [{ id: crypto.randomUUID(), blocks: [{ id: crypto.randomUUID(), type: 'paragraph', schemaVersion: 1, content: { runs: [], align: 'right' } }] }, { id: crypto.randomUUID(), blocks: [] }] }).ok).toBe(true);
  });
  it('cleans the markup of quote and image captions', () => {
    const quote = ok('quote', { runs: [], caption: '<script>x</script><strong onclick="bad()">Автор</strong>' });
    expect(quote.ok).toBe(true);
    expect(JSON.stringify(quote)).not.toMatch(/script|onclick/);
    const image = ok('image', { caption: '<img src=x onerror=bad()><em>Подпись</em>' });
    expect(JSON.stringify(image)).not.toMatch(/onerror|<img/);
    expect(JSON.stringify(image)).toContain('Подпись');
  });
});

describe('learning package preparation (PR 561)', () => {
  it('decides for every known block type how it travels in a package, and for nothing else', async () => {
    const { PACKAGE_BLOCK_SUPPORT } = await import('@lms/shared/longread-package');
    const { KNOWN_BLOCK_TYPES } = await import('./longread-blocks.js');
    expect(Object.keys(PACKAGE_BLOCK_SUPPORT).sort()).toEqual([...KNOWN_BLOCK_TYPES].sort());
  });

  it('stores the package settings with the longread and refuses a made-up field', async () => {
    const { longreadSettingsSchema } = await import('./longreads.schemas.js');
    const { exchangeContentSchema } = await import('./longread-exchange-format.js');
    expect(longreadSettingsSchema.parse({}).package).toBeUndefined();
    expect(longreadSettingsSchema.parse({ package: {} }).package).toEqual({ viewDays: null, blockPrint: false });
    expect(longreadSettingsSchema.parse({ package: { viewDays: 14, blockPrint: true } }).package).toEqual({ viewDays: 14, blockPrint: true });
    expect(longreadSettingsSchema.safeParse({ package: { viewDays: 0 } }).success).toBe(false);
    expect(longreadSettingsSchema.safeParse({ package: { profile: 'scorm12' } }).success).toBe(false);
    // The exchange file carries the settings as they are, so a copy keeps the package settings.
    expect(exchangeContentSchema.shape.settings.parse({ package: { viewDays: 7 } }).package).toEqual({ viewDays: 7, blockPrint: false });
  });
});

describe('picture movement (PR 591)', () => {
  const image = { fileId: null, alt: 'Станок', caption: '', width: 100, align: 'center' };
  const area = { id: '00000000-0000-4000-8000-000000000001', shape: 'rect', points: [{ x: 10, y: 10 }, { x: 40, y: 50 }], motion: 'sway', delay: 0 };
  it('keeps the movement settings of a picture and fills their defaults', () => {
    const result = ok('image', { ...image, motion: { mode: 'parts', parts: [area] } });
    expect(result).toMatchObject({ ok: true, known: true, content: { motion: { speed: 'normal', repeat: 'loop', printFrame: 'start', parts: [{ shape: 'rect' }] } } });
    expect(ok('image', image)).toMatchObject({ ok: true });
    expect((ok('image', image) as { content: object }).content).not.toHaveProperty('motion');
  });
  it('refuses a movement that carries code, unknown keys or an impossible shape', () => {
    for (const motion of [{ mode: 'preset', onload: 'x' }, { mode: 'preset', preset: 'explode' }, { mode: 'parts', parts: [] }, { mode: 'parts', parts: [{ ...area, points: [{ x: 1, y: 1 }] }] }, { mode: 'steps', steps: [{ scale: 900 }] }]) {
      expect(ok('image', { ...image, motion })).toMatchObject({ ok: false });
    }
  });
});

describe('longread sections', () => {
  const nested = (id: number, type: string, content: unknown) => ({
    id: `58900000-0000-4000-8000-${String(id).padStart(12, '0')}`, type, content,
  });

  it('shares the container depth limit across sections and columns', () => {
    const section = { blocks: [nested(1, 'paragraph', { runs: [{ text: 'Text' }] })] };
    const columns = { count: 2, columns: [
      { id: nested(2, '', {}).id, blocks: [nested(3, 'section', section)] },
      { id: nested(4, '', {}).id, blocks: [] },
    ] };
    const third = { blocks: [nested(5, 'columns', columns)] };
    expect(ok('section', third)).toMatchObject({ ok: true, known: true });
    expect(ok('section', { blocks: [nested(6, 'section', third)] })).toMatchObject({ ok: false, message: expect.stringContaining('Nesting is limited') });
  });

  it('only accepts document file IDs and exactly the allowed background fields', () => {
    const image = { kind: 'image', dim: 65, fileId: nested(1, '', {}).id };
    expect(ok('section', { height: 'screen', background: image }).ok).toBe(true);
    expect(ok('section', { background: { ...image, url: 'https://example.invalid/image' } }).ok).toBe(false);
    expect(ok('section', { background: { ...image, dim: 101 } }).ok).toBe(false);
    expect(ok('section', { background: { kind: 'video', fileId: image.fileId, dim: 65 } }).ok).toBe(false);
    expect(ok('section', { blocks: [nested(2, 'paragraph', { runs: [], html: '<p>Text</p>' })] }).ok).toBe(false);
  });
});
