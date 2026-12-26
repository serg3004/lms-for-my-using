import { useTranslation } from 'react-i18next';

import { downloadCsvFile, downloadXlsxFile } from '../../shared/downloadCsv.js';
import type { UserFieldView } from '../../shared/api/userFields.js';
import { fieldLabel, languageOf } from '../user-fields/model.js';
import { importLimits, templateRows, toCsv } from './importFile.js';

const locales = ['en', 'ru', 'kk', 'zh'] as const;

/** PR 492: the other way in, a file made from a template; the reference shows only the pasted list, so this one is folded. */
export function FromFile({ busy, fields, onFile }: { busy: boolean; fields: UserFieldView[]; onFile: (file: File) => void }) {
  const { t, i18n } = useTranslation();
  const locale = locales.find((code) => i18n.language.startsWith(code)) ?? 'en';
  const editable = fields.filter((field) => field.editable !== false);
  function downloadTemplate(kind: 'xlsx' | 'csv') {
    const rows = templateRows(locale, fields);
    const name = t('usersImport.templateFile');
    if (kind === 'csv') downloadCsvFile(`${name}.csv`, toCsv(rows));
    else void downloadXlsxFile(`${name}.xlsx`, rows, name, { styled: true });
  }
  return <details className="imp-more">
    <summary>{t('people.import.fromFile')}</summary>
    <p>{t('usersImport.templateHint')}</p>
    <p>{t('identity.importHint')}</p>
    {editable.length > 0 ? <p>{t('userFields.importFields', { names: editable.map((field) => fieldLabel(field, languageOf(i18n.language))).join(', ') })}</p> : null}
    <p>{t('usersImport.limits', { rows: importLimits.maxRows, mb: importLimits.maxFileBytes / 1024 / 1024, batch: importLimits.batchSize })}</p>
    <div className="td-actions">
      <button className="admin-btn admin-btn--secondary" type="button" onClick={() => downloadTemplate('xlsx')}>{t('usersImport.templateXlsx')}</button>
      <button className="admin-btn admin-btn--secondary" type="button" onClick={() => downloadTemplate('csv')}>{t('usersImport.templateCsv')}</button>
    </div>
    <label htmlFor="users-import-file">{t('usersImport.chooseFile')}</label>
    <input id="users-import-file" type="file" accept=".xlsx,.csv" disabled={busy} onChange={(event) => { const file = event.target.files?.[0]; if (file) onFile(file); event.target.value = ''; }} />
  </details>;
}
