import { useEffect, useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { downloadCsvFile } from '../../shared/downloadCsv.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { useOptionalSession } from '../../shared/session.js';
import { Button } from '../../shared/ui.js';
import { WindowFrame } from '../../shared/windowFrame.js';
import { languageOf } from '../user-fields/model.js';
import { useUserFieldViews } from '../user-fields/useUserFieldViews.js';
import { importLimits, templateRows, toCsv, type ImportColumn } from './importFile.js';
import { ImportCounters, ImportRowsTable } from './PasteRows.js';
import { useProblemText } from './useProblemText.js';
import { useUsersImport } from './useUsersImport.js';

/**
 * Stage 28.4: «Импорт пользователей» (reference `dlg-import`): lines pasted from Excel or a CSV file, the check of every line on the spot
 * and «Загрузить N». The same flow as the import page: the server checks and creates, each person gets an invitation.
 */
export function ImportWindow({ organizationId, onClose, onDone }: { organizationId: string; onClose: () => void; onDone: (created: number) => void }) {
  const { t, i18n } = useTranslation();
  // The import page with the templates is the administrator's; the others take the template here.
  const isAdmin = useOptionalSession()?.currentUser?.roles.includes('admin') ?? true;
  const [text, setText] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const userFields = useUserFieldViews('users');
  const flow = useUsersImport(organizationId, (column: ImportColumn) => t(`usersImport.columns.${column}`), userFields.fields);
  const problemText = useProblemText(userFields.fields);
  const ready = flow.rows.filter((row) => row.status === 'ok').length;
  const busy = flow.phase === 'creating';

  function change(next: string) { setText(next); flow.readText(next, 'department'); }
  const created = flow.rows.filter((row) => row.status === 'created').length;
  useEffect(() => { if (flow.phase === 'done' && created > 0) onDone(created); }, [flow.phase]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <WindowFrame
      footer={<>
        <Button onClick={onClose} type="button" variant="secondary">{t('common.cancel', 'Cancel')}</Button>
        <Button disabled={busy || ready === 0} onClick={() => void flow.create()} type="button"><LineIcon name="upload" size={16} /> {t('people.import.load')} {ready || ''}</Button>
      </>}
      onClose={onClose}
      open
      title={t('people.import.title')}
      wide
    >
      <p className="lr-msg"><Trans components={{ b: <b /> }} i18nKey="people.import.text" /></p>
      <div className="lr-field">
        <label htmlFor="users-import-paste">{t('people.import.data')}</label>
        <textarea className="lr-input import-t" id="users-import-paste" onChange={(event) => change(event.target.value)} placeholder={t('people.import.placeholder')} rows={6} value={text} />
      </div>
      <div className="import-actions">
        <Button onClick={() => change(t('people.import.sample'))} size="sm" type="button" variant="secondary"><LineIcon name="layers" size={16} /> {t('people.import.pasteSample')}</Button>
        <Button onClick={() => file.current?.click()} size="sm" type="button" variant="secondary"><LineIcon name="upload" size={16} /> {t('people.import.chooseFile')}</Button>
        {isAdmin ? null : <Button onClick={() => downloadCsvFile(`${t('usersImport.templateFile')}.csv`, toCsv(templateRows(languageOf(i18n.language), userFields.fields)))} size="sm" type="button" variant="secondary"><LineIcon name="download" size={16} /> {t('usersImport.templateCsv')}</Button>}
        <input accept=".xlsx,.csv" aria-label={t('people.import.chooseFile')} hidden onChange={(event) => { const chosen = event.target.files?.[0]; event.target.value = ''; if (chosen) { setText(''); void flow.readFile(chosen); } }} ref={file} type="file" />
      </div>
      {flow.failure ? <p className="lr-msg" role="alert"><LineIcon name="flag" size={16} /> {t(`usersImport.${flow.failure}`, { mb: importLimits.maxFileBytes / 1024 / 1024, rows: importLimits.maxRows })}</p> : null}
      {flow.rows.length > 0
        ? <><ImportCounters rows={flow.rows} /><ImportRowsTable problemText={problemText} rows={flow.rows} /></>
        : <div className="lr-empty-s">{t('people.import.empty')}</div>}
    </WindowFrame>
  );
}
