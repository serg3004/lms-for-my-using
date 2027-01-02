import { longreadSectionSchema } from '@lms/shared/longread-theme';
import { useId, useState, type ComponentType, type ReactNode } from 'react';
import type { TFunction } from 'i18next';
import type { ReaderBlock } from '../../shared/api/longreads.js';
import { MAX_CONTAINER_DEPTH, MAX_ITEMS, MAX_SLOT_BLOCKS, tableValid, type ColumnsContent, type ItemsContent, type TableContent } from '../longread-editor/composite.js';
import { Tabs } from '../../shared/ui.js';
import { runsValid } from './model.js';
import { Runs, textStyle } from './readerText.js';
import { SectionBlock } from './SectionBlock.js';

export type ContentProps = { blocks: ReaderBlock[]; chapter: string; allowCopy: boolean; navigate: (chapter: string) => void; t: TFunction; depth?: number; inReader?: boolean; wideChapter?: boolean; chapterPadding?: boolean; measure?: boolean; offline?: boolean };
/** `Content` draws the blocks inside: the reader passes itself. */
type CompositeProps = Omit<ContentProps, 'blocks'> & { block: ReaderBlock; depth: number; Content: ComponentType<ContentProps> };
type Draw = (blocks: ReaderBlock[], key: string) => ReactNode;

const isCell = (cell: TableContent['rows'][number]['cells'][number]) =>
  cell && Number.isInteger(cell.colSpan) && cell.colSpan >= 1 && Number.isInteger(cell.rowSpan) && cell.rowSpan >= 1 && runsValid(cell.runs);

/** A table that arrived from the server is drawn only when its shape holds together. */
function isTable(table: TableContent) {
  if (!Array.isArray(table.rows) || !table.rows.every((row) => Array.isArray(row?.cells) && row.cells.every(isCell))) return false;
  if (table.widths !== undefined && (!Array.isArray(table.widths) || !table.widths.every((width) => Number.isFinite(width) && width > 0))) return false;
  return tableValid(table);
}

function TableView({ table, navigate }: { table: TableContent; navigate: (chapter: string) => void }) {
  const row = ({ cells }: TableContent['rows'][number], index: number, Tag: 'td' | 'th') => <tr key={index}>{cells.map((cell, column) => cell.covered ? null :
    <Tag key={column} scope={Tag === 'th' ? 'col' : undefined} colSpan={cell.colSpan} rowSpan={cell.rowSpan}
      style={{ ...textStyle, border: '1px solid var(--color-border)', padding: 8 }}><Runs runs={cell.runs} navigate={navigate} /></Tag>)}</tr>;
  const widthSum = table.widths?.reduce((sum, width) => sum + width, 0) ?? 1;
  return <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', borderCollapse: 'collapse' }}>
    {table.widths && <colgroup>{table.widths.map((width, index) => <col key={index} style={{ width: `${100 * width / widthSum}%` }} />)}</colgroup>}
    {table.headerRow && <thead>{row(table.rows[0]!, 0, 'th')}</thead>}
    <tbody>{table.rows.slice(table.headerRow ? 1 : 0).map((item, index) => row(item, index, 'td'))}</tbody>
  </table></div>;
}

const isColumns = (columns: ColumnsContent['columns']) => Array.isArray(columns) && [2, 3].includes(columns.length) && columns.every((column) => Array.isArray(column?.blocks));

function ColumnsView({ columns, draw }: { columns: ColumnsContent['columns']; draw: Draw }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 10rem), 1fr))', gap: 12 }}>
      {columns.map((column, index) => <div style={{ minWidth: 0 }} key={index}>{draw(column.blocks, String(index))}</div>)}
    </div>
  );
}

function areItems(items: ItemsContent['items']) {
  if (!Array.isArray(items) || !items.length || items.length > MAX_ITEMS || !items.every((item) => typeof item?.id === 'string' && typeof item.title === 'string' && Array.isArray(item.blocks))) return false;
  return new Set(items.map((item) => item.id)).size === items.length;
}

export function Composite({ block, depth, Content, ...props }: CompositeProps) {
  const { t, navigate } = props;
  const id = useId();
  const [active, setActive] = useState<string>();
  const unsupported = <p role="note">{t('longreadReader.unsupported')}</p>;
  const content = block.content;
  if (!content || typeof content !== 'object') return unsupported;
  if (block.type === 'table') return isTable(content as TableContent) ? <TableView navigate={navigate} table={content as TableContent} /> : unsupported;
  if (depth >= MAX_CONTAINER_DEPTH) return unsupported;
  const draw: Draw = (blocks, key) => <Content {...props} blocks={blocks.slice(0, MAX_SLOT_BLOCKS).filter((item) => item && typeof item.type === 'string')} chapter={`${props.chapter}-${id}-${key}`} depth={depth + 1} wideChapter={false} chapterPadding={false} />;
  if (block.type === 'section') {
    const parsed = longreadSectionSchema.safeParse(content);
    return parsed.success ? <SectionBlock section={parsed.data} t={t} inReader={props.inReader === true}>{draw(parsed.data.blocks, 'section')}</SectionBlock> : unsupported;
  }
  if (block.type === 'columns') {
    const { columns } = content as ColumnsContent;
    return isColumns(columns) ? <ColumnsView columns={columns} draw={draw} /> : unsupported;
  }
  const { items } = content as ItemsContent;
  if (!areItems(items)) return unsupported;
  if (block.type === 'accordion') return <>{items.map((item, index) => <details key={index} open={item.open === true}>
    <summary style={{ minHeight: 44 }}>{item.title}</summary>{draw(item.blocks, String(index))}
  </details>)}</>;
  const tab = items.find((item) => item.id === active) ?? items[0]!;
  return <>
    <Tabs label={t('longread.composite.tabList')} tabs={items.map((item) => ({ key: item.id, label: item.title }))} value={tab.id} onChange={setActive} idPrefix={id} />
    <div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-tab-${tab.id}`}>{draw(tab.blocks, tab.id)}</div>
  </>;
}
