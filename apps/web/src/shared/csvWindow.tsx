import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { downloadXlsxFile } from './downloadCsv.js';
import { LineIcon } from './lineIcons.js';
import { Button } from './ui.js';
import { WindowFrame } from './windowFrame.js';

type Rows = Array<Array<string | number>>;

/** The table as text a spreadsheet understands: semicolons between cells, quotes around each, formulas neutralised. */
function tableText(rows: Rows): string {
  const cell = (value: string | number) => {
    const text = String(value);
    const safe = typeof value === 'string' && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  return rows.map((row) => row.map(cell).join(';')).join('\n');
}

/**
 * Stage 28.6: the window «Экспорт» of the reference: the table of what is on the screen shown as text to copy into a spreadsheet,
 * with a button for an Excel file of the same rows.
 */
export function CsvWindow({ title, rows, fileName, onClose }: { title: string; rows: Rows; fileName: string; onClose: () => void }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const text = tableText(rows);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setCopied(true); } catch { area.current?.select(); }
  };
  return (
    <WindowFrame
      footer={<>
        <Button className="export-excel" onClick={() => void downloadXlsxFile(`${fileName}.xlsx`, rows, title, { styled: true })} type="button" variant="ghost"><LineIcon name="download" size={16} /> <span>{t('csvWindow.excel')}</span></Button>
        <Button onClick={onClose} type="button" variant="secondary">{t('common.close', 'Close')}</Button>
        <Button onClick={() => void copy()} type="button"><LineIcon name="copy" size={16} /> {copied ? t('csvWindow.copied') : t('csvWindow.copy')}</Button>
      </>}
      onClose={onClose}
      open
      title={title}
      wide
    >
      <p className="lr-msg">{t('csvWindow.text', { rows: t('csvWindow.rows', { count: Math.max(0, rows.length - 1) }) })}</p>
      <textarea aria-label={t('csvWindow.area')} className="ds-input ds-textarea import-t" readOnly ref={area} rows={12} value={text} />
    </WindowFrame>
  );
}
