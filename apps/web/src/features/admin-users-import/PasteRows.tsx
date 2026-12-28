import { useTranslation } from 'react-i18next';

import { LineIcon } from '../../shared/lineIcons.js';
import { Badge, TableWrap } from '../../shared/ui.js';
import type { ImportRowState } from './useUsersImport.js';

const shownRows = 40;

/** The three counters above the check result («Строк», «Готовы к загрузке», «С ошибками»). */
export function ImportCounters({ rows }: { rows: ImportRowState[] }) {
  const { t } = useTranslation();
  const bad = rows.filter((row) => row.status === 'bad').length;
  return (
    <div className="lib-kpis">
      <div className="lib-kpi lib-kpi--still"><b>{rows.length}</b><span>{t('people.import.rows')}</span></div>
      <div className="lib-kpi lib-kpi--still"><b>{rows.length - bad}</b><span>{t('people.import.ready')}</span></div>
      <div className="lib-kpi lib-kpi--still"><b>{bad}</b><span>{t('people.import.withErrors')}</span></div>
    </div>
  );
}

/** One line per person with the result of the check: «Готово» or what is wrong. */
export function ImportRowsTable({ rows, problemText }: { rows: ImportRowState[]; problemText: (problem: ImportRowState['problems'][number]) => string }) {
  const { t } = useTranslation();
  return (
    <TableWrap>
      <table>
        <thead><tr><th>#</th><th>{t('people.import.person')}</th><th>{t('usersImport.colEmail')}</th><th>{t('admin.users.col.role')}</th><th>{t('people.import.check')}</th></tr></thead>
        <tbody>
          {rows.slice(0, shownRows).map((row) => (
            <tr key={row.line}>
              <td>{row.line}</td>
              <td>{[row.values.lastName, row.values.firstName].filter(Boolean).join(' ')}</td>
              <td>{row.values.email}</td>
              <td>{row.values.role || t('admin.roles.options.learner')}</td>
              <td>{row.status === 'bad'
                ? <Badge variant="overdue"><LineIcon name="alert" size={14} /> {row.problems.map(problemText).join(' ')}</Badge>
                : <Badge variant="done"><LineIcon name="check" size={14} /> {row.status === 'created' ? t('people.import.created') : t('people.import.done')}</Badge>}
                {row.status !== 'bad' && row.note ? <><br /><small>{t(`people.import.note.${row.note}`)}</small></> : null}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length > shownRows ? <p className="lr-msg">{t('usersImport.moreProblems', { count: rows.length - shownRows })}</p> : null}
    </TableWrap>
  );
}
