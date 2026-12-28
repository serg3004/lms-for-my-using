import { useTranslation } from 'react-i18next';

import { ActivationQrSheet } from '../admin-users/ActivationQrSheet.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { DataTable, type Column } from '../../shared/ui.js';
import type { ImportProblem } from './importFile.js';
import { ImportCounters } from './PasteRows.js';
import type { ImportRowState, useUsersImport } from './useUsersImport.js';

const shownProblems = 200;
type Flow = ReturnType<typeof useUsersImport>;

/** The rows that did not pass the check, with the words of each problem. */
function ProblemRows({ rows, text }: { rows: ImportRowState[]; text: (problem: ImportProblem) => string }) {
  const { t } = useTranslation();
  const columns: Column<ImportRowState>[] = [
    { key: 'line', label: t('usersImport.colRow'), priority: 'primary', render: (row) => row.line },
    { key: 'email', label: t('usersImport.colEmail'), priority: 'secondary', render: (row) => row.values.email ?? '—' },
    { key: 'problem', label: t('usersImport.colProblem'), priority: 'primary', render: (row) => row.problems.map(text).join(' ') },
  ];
  return <>
    <h3>{t('usersImport.problemsTitle')}</h3>
    <DataTable label={t('usersImport.problemsTitle')} columns={columns} density="dense" rows={rows.slice(0, shownProblems)} keyExtractor={(row) => String(row.line)} emptyMessage={t('usersImport.noProblems')} responsiveDetails={{ label: t('courses.details'), expandLabel: (row) => `${t('courses.details')}: ${row.line}`, collapseLabel: (row) => `${t('courses.details')}: ${row.line}` }} />
    {rows.length > shownProblems ? <p>{t('usersImport.moreProblems', { count: rows.length - shownProblems })}</p> : null}
  </>;
}

/** What can be done next: create the people that passed, print the QR cards, download the report. */
function NextActions({ flow, ready, created, onReport }: { flow: Flow; ready: number; created: ImportRowState[]; onReport: () => void }) {
  const { t } = useTranslation();
  const qrUserIds = created.flatMap((row) => row.userId ? [row.userId] : []);
  const creating = flow.phase === 'creating';
  return (
    <div className="td-actions">
      {flow.phase === 'checked' || creating ? <button className="admin-btn admin-btn--primary" type="button" disabled={creating || ready === 0} onClick={() => void flow.create()}>{creating ? t('usersImport.creating') : t('usersImport.create', { count: ready })}</button> : null}
      {flow.phase === 'done' && qrUserIds.length > 0 ? <ActivationQrSheet key={qrUserIds[0]} userIds={qrUserIds} /> : null}
      {flow.phase === 'done' ? <button className="admin-btn admin-btn--secondary" type="button" onClick={onReport}>{t('usersImport.downloadReport')}</button> : null}
    </div>
  );
}

/** Rows that are fine but will not get the courses of their position. */
function ImportNotes({ rows }: { rows: Flow['rows'] }) {
  const { t } = useTranslation();
  return <>{(['position_unknown', 'position_without_department'] as const).map((note) => {
    const lines = rows.filter((row) => row.status !== 'bad' && row.note === note).map((row) => row.line);
    return lines.length > 0 ? <p key={note} role="status">{t(`people.import.note.${note}`)} {t('people.import.noteLines', { lines: lines.slice(0, 20).join(', ') })}</p> : null;
  })}</>;
}

/** The right card of the import page («Результат проверки»): counters, the rows with problems and what to do next. */
export function ImportResultCard({ flow, text, onReport }: { flow: Flow; text: (problem: ImportProblem) => string; onReport: () => void }) {
  const { t } = useTranslation();
  const bad = flow.rows.filter((row) => row.status === 'bad');
  const ok = flow.rows.filter((row) => row.status === 'ok');
  const created = flow.rows.filter((row) => row.status === 'created');
  const unsent = created.filter((row) => row.invitationDelivered === false).length;
  const summary = flow.phase === 'done' ? t('usersImport.doneSummary', { created: created.length, failed: bad.length + ok.length }) : t('usersImport.checkResult', { ok: ok.length, bad: bad.length });

  return (
    <section className="lr-card">
      <div className="lr-ch"><h3>{t('people.import.resultTitle')}</h3></div>
      <div className="lr-cb">
      {flow.phase === 'empty' ? <p className="hnt"><LineIcon name="bot" size={16} /><span>{t('people.import.pageHint')}</span></p> : <>
        <ImportCounters rows={flow.rows} />
        {flow.phase === 'checking' ? null : <p role="status">{summary}</p>}
        <ImportNotes rows={flow.rows} />
        {unsent > 0 ? <p role="status">{t('usersImport.notDelivered', { count: unsent })}</p> : null}
        {bad.length > 0 ? <ProblemRows rows={bad} text={text} /> : flow.phase !== 'done' ? <p>{t('usersImport.noProblems')}</p> : null}
        <NextActions created={created} flow={flow} onReport={onReport} ready={ok.length} />
      </>}
      </div>
    </section>
  );
}
