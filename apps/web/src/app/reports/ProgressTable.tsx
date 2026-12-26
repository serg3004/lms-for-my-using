import { useTranslation } from 'react-i18next';

import type { ProgressResponse, ProgressRow, ReportConfig, SortKey } from '../../shared/api/reportLibrary.js';
import { PersonCell } from '../../shared/learning.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { Button, TableWrap } from '../../shared/ui.js';

const NUMBER_COLUMNS = new Set(['assigned', 'passed', 'failed', 'inProgress', 'notStarted', 'overdue', 'percent', 'avgScore']);
const PAGE_SIZES = [10, 20, 50];

function cellText(row: ProgressRow, key: string): string {
  if (key === 'avgScore') return row.avgScore === null ? '—' : String(row.avgScore);
  if (NUMBER_COLUMNS.has(key)) return String(row[key as keyof ProgressRow] ?? 0);
  return String(row[key as 'name' | 'department' | 'position' | 'group'] ?? '—');
}

function Cell({ row, column, people }: { row: ProgressRow; column: string; people: boolean }) {
  if (column === 'name') return <td>{people ? <PersonCell id={row.id} name={row.name} /> : <b>{row.name}</b>}</td>;
  if (column === 'percent') {
    return <td><span className="an-percent"><i aria-hidden="true" style={{ width: `${Math.min(100, row.percent)}%` }} /><span>{row.percent}%</span></span></td>;
  }
  return <td>{cellText(row, column)}</td>;
}

type Columns = ProgressResponse['columns'];

function Head({ columns, config, onChange }: { columns: Columns; config: ReportConfig; onChange: (config: ReportConfig) => void }) {
  return (
    <thead>
      <tr>
        {columns.map((column) => {
          const sortable = column.key === 'name' || NUMBER_COLUMNS.has(column.key);
          const sorted = config.sort === column.key;
          const up = config.direction === 'asc';
          return (
            <th aria-sort={sorted ? (up ? 'ascending' : 'descending') : undefined} key={column.key} scope="col">
              {sortable ? (
                <button className="an-sort" onClick={() => onChange({ ...config, sort: column.key as SortKey, direction: sorted && up ? 'desc' : 'asc' })} type="button">
                  {column.label}{sorted ? (up ? ' ▲' : ' ▼') : ''}
                </button>
              ) : column.label}
            </th>
          );
        })}
      </tr>
    </thead>
  );
}

type PagerProps = { page: number; perPage: number; total: number; onPage: (page: number) => void; onPerPage: (perPage: number) => void };

function Pager({ page, perPage, total, onPage, onPerPage }: PagerProps) {
  const { t } = useTranslation();
  return (
    <div className="an-pager">
      <span>{t('admin.reportsPage.range', { from: total ? (page - 1) * perPage + 1 : 0, to: Math.min(total, page * perPage), total })}</span>
      <select aria-label={t('admin.reportsPage.rowsPerPage')} onChange={(event) => onPerPage(Number(event.target.value))} value={perPage}>
        {PAGE_SIZES.map((size) => <option key={size} value={size}>{t('admin.reportsPage.perPage', { n: size })}</option>)}
      </select>
      <button aria-label={t('admin.reportsPage.prevPage')} className="an-icon an-ctl__back" disabled={page <= 1} onClick={() => onPage(page - 1)} type="button"><LineIcon name="chevronRight" size={16} /></button>
      <button aria-label={t('admin.reportsPage.nextPage')} className="an-icon" disabled={page * perPage >= total} onClick={() => onPage(page + 1)} type="button"><LineIcon name="chevronRight" size={16} /></button>
    </div>
  );
}

type Props = Omit<PagerProps, 'total'> & {
  title: string;
  data: ProgressResponse;
  columns: Columns;
  config: ReportConfig;
  onChange: (config: ReportConfig) => void;
  onColumns: () => void;
};

/** The table of the chosen slice with its sorting, columns and pages. */
export function ProgressTable({ title, data, columns, config, onChange, onColumns, ...pager }: Props) {
  const { t } = useTranslation();
  return (
    <section className="an-card an-table an-progress-table">
      <header>
        <h2>{title}: {data.total}</h2>
        <Button onClick={onColumns} size="sm" type="button" variant="secondary"><LineIcon name="gear" size={14} /> {t('admin.reportsPage.columns')}</Button>
      </header>
      <TableWrap>
        <table className="ds-data-table">
          <Head columns={columns} config={config} onChange={onChange} />
          <tbody>
            {data.rows.map((row) => (
              <tr key={row.id}>{columns.map((column) => <Cell column={column.key} key={column.key} people={data.dimension === 'users'} row={row} />)}</tr>
            ))}
          </tbody>
        </table>
      </TableWrap>
      <Pager {...pager} total={data.total} />
    </section>
  );
}
