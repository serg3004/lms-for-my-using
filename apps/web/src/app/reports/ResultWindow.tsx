import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { ReportConfig, ReportFile, ReportFormat } from '../../shared/api/reportLibrary.js';
import { formatDate } from '../../shared/formatDate.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { Button, TableWrap } from '../../shared/ui.js';
import { WindowFrame } from '../../shared/windowFrame.js';
import { saveReportFile } from './download.js';
import { FORMAT_LABELS } from './model.js';

export type MadeReport = { file: ReportFile; config: ReportConfig; format: ReportFormat };

const PREVIEW = 15;

/** A made report: the first rows, copy and download (reference `dlg-rres`). */
export function ResultWindow({ made, onClose }: { made: MadeReport; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const [note, setNote] = useState<string | null>(null);
  const { file, config, format } = made;
  const [head = [], ...rows] = file.rows;
  const at = formatDate(new Date(), i18n.language, { dateStyle: 'short', timeStyle: 'short' }).replace(',', '');
  const copy = () => {
    const text = file.rows.map((row) => row.join('\t')).join('\n');
    Promise.resolve(navigator.clipboard?.writeText(text)).then(() => setNote(t('admin.reportsPage.copied')), () => setNote(t('admin.reportsPage.copyFailed')));
  };
  return (
    <WindowFrame
      footer={<>
        <Button onClick={onClose} type="button" variant="secondary">{t('common.close', 'Close')}</Button>
        <Button onClick={copy} type="button" variant="secondary"><LineIcon name="copy" size={16} /> {t('admin.reportsPage.copyTable')}</Button>
        <Button onClick={() => void saveReportFile(file, format).catch(() => setNote(t('admin.reportsPage.exportError')))} type="button"><LineIcon name="download" size={16} /> {t('admin.reportsPage.downloadAs', { format: FORMAT_LABELS[format] })}</Button>
      </>}
      onClose={onClose}
      open
      title={file.sheetName}
      wide
    >
      <p className="an-rsum">
        <span className="an-bdg is-info">{t('admin.reportsPage.rowCount', { count: rows.length })}</span>
        <span className="an-bdg is-pri">{FORMAT_LABELS[format]}</span>
        <span className="an-bdg">{t(`admin.reportsPage.period.${config.period}`)}</span>
        <span className="ds-msg">{t('admin.reportsPage.madeAt', { at })}</span>
      </p>
      {rows.length === 0 ? <div className="an-empty"><b>{t('admin.reportsPage.noData')}</b><p>{t('admin.reportsPage.noDataHint')}</p></div> : (
        <div className="an-framed an-framed--scroll">
          <TableWrap>
            <table className="ds-data-table">
              <thead><tr>{head.map((cell) => <th key={cell} scope="col">{cell}</th>)}</tr></thead>
              <tbody>{rows.slice(0, PREVIEW).map((row, index) => <tr key={index}>{row.map((cell, column) => <td key={column}>{cell}</td>)}</tr>)}</tbody>
            </table>
          </TableWrap>
        </div>
      )}
      {rows.length > PREVIEW && <p className="ds-msg">{t('admin.reportsPage.firstRows', { count: rows.length })}</p>}
      {note && <p className="an-note" role="status">{note}</p>}
    </WindowFrame>
  );
}
