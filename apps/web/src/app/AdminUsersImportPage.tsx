import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AdminPageHeader, AdminPageLayout, type AdminNavItem } from '../shared/adminPage.js';
import { downloadCsvFile } from '../shared/downloadCsv.js';
import { useSession } from '../shared/session.js';
import { Button, Textarea } from '../shared/ui.js';
import { LineIcon } from '../shared/lineIcons.js';
import { importLimits, toCsv, type ImportColumn } from '../features/admin-users-import/importFile.js';
import { useUsersImport, type ImportRowState } from '../features/admin-users-import/useUsersImport.js';
import { FromFile } from '../features/admin-users-import/FromFile.js';
import { ImportResultCard } from '../features/admin-users-import/ImportResultCard.js';
import { useProblemText } from '../features/admin-users-import/useProblemText.js';
import { useUserFieldViews } from '../features/user-fields/useUserFieldViews.js';

/** PR 492: import of people from an Excel or CSV file: template, file, server check, creation with invitations, report. */
export function AdminUsersImportPage() {
  const { t } = useTranslation();
  const { currentUser } = useSession();
  const navItems: AdminNavItem[] = [
    { label: t('admin.title', 'Admin dashboard'), href: '/admin' },
    { label: t('admin.users.title', 'Users'), href: '/admin/users' },
    { label: t('usersImport.title'), href: '/admin/users/import', isCurrent: true },
  ];
  const fieldName = (column: ImportColumn) => t(`usersImport.columns.${column}`);
  const userFields = useUserFieldViews('users');
  const flow = useUsersImport(currentUser?.organizationId ?? '', fieldName, userFields.fields);
  const text = useProblemText(userFields.fields);
  const [pasted, setPasted] = useState('');
  const [nothing, setNothing] = useState(false);
  function paste(next: string) { setPasted(next); flow.readText(next, 'position'); }
  const ok = flow.rows.filter((row) => row.status === 'ok');
  const busy = flow.phase === 'checking' || flow.phase === 'creating';

  function downloadReport() {
    const status = (row: ImportRowState) => t(`usersImport.reportStatus.${row.status === 'created' ? 'created' : 'skipped'}`);
    const rows = [[t('usersImport.colRow'), t('usersImport.colEmail'), t('usersImport.doneTitle'), t('usersImport.colProblem')],
      ...flow.rows.map((row) => [String(row.line), row.values.email ?? '', status(row), row.problems.map(text).join(' ')])];
    downloadCsvFile(`${t('usersImport.templateFile')}-report.csv`, toCsv(rows));
  }

  return <AdminPageLayout brandLabel={t('admin.navLink', 'Admin')} sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')} navItems={navItems}>
    <div className="hd-page lr-page">
    <AdminPageHeader eyebrow={t('usersImport.eyebrow')} title={t('usersImport.title')} subtitle={t('people.import.pageSubtitle')} primary={<Button onClick={() => paste(t('people.import.pageSample'))} type="button" variant="secondary">{t('people.import.pasteSample')}</Button>} />
    <div className="split2">
    <section className="lr-card">
      <div className="lr-ch"><h3>{t('people.import.list')}</h3></div>
      <div className="lr-cb">
        <Textarea aria-label={t('people.import.listLabel')} disabled={busy} onChange={(event) => paste(event.target.value)} placeholder={t('people.import.pagePlaceholder')} rows={9} value={pasted} />
        {flow.phase !== 'done' ? <Button disabled={busy || (flow.phase !== 'empty' && ok.length === 0)} onClick={() => { if (ok.length) void flow.check(); else setNothing(true); }} type="button"><LineIcon name="check" size={16} /> {flow.phase === 'checking' ? t('usersImport.checking') : t('usersImport.check')}</Button> : null}
        {nothing && flow.phase === 'empty' ? <p role="status">{t('people.import.empty')}</p> : null}
        {flow.fileName ? <p>{flow.fileName}</p> : null}
        {flow.failure ? <p className="admin-form__error" role="alert">{t(`usersImport.${flow.failure}`, { mb: importLimits.maxFileBytes / 1024 / 1024, rows: importLimits.maxRows })}</p> : null}
        {flow.phase !== 'empty' ? <p role="status">{t('usersImport.rowsInFile', { count: flow.rows.length })}</p> : null}
      </div>
    </section>
    <ImportResultCard flow={flow} onReport={downloadReport} text={text} />
    </div>
    <FromFile busy={busy} fields={userFields.fields} onFile={(file) => { setPasted(''); void flow.readFile(file); }} />
    </div>
  </AdminPageLayout>;
}
