import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { listDepartments } from '../../shared/api/departments.js';
import { runReport, type ReportConfig, type ReportFormat, type ReportPeriod, type TemplateInfo } from '../../shared/api/reportLibrary.js';
import { Segmented } from '../../shared/learning.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { Button } from '../../shared/ui.js';
import { WindowFrame } from '../../shared/windowFrame.js';
import { FORMAT_LABELS, periodProblem, REPORT_FORMATS, withPeriod } from './model.js';

const PERIODS: readonly ReportPeriod[] = ['all', '7', '30', '90', '365', 'custom'];

type Props = {
  template: TemplateInfo;
  onClose: () => void;
  onMake: (config: ReportConfig, format: ReportFormat) => void;
  onSave: (config: ReportConfig) => void;
  /** Stands aside (keeping the choices) while the window that names the report is open. */
  hidden?: boolean;
};

type FieldsProps = { config: ReportConfig; onConfig: (config: ReportConfig) => void; format: ReportFormat; onFormat: (format: ReportFormat) => void };

function Fields({ config, onConfig, format, onFormat }: FieldsProps) {
  const { t } = useTranslation();
  const [departments, setDepartments] = useState<Array<{ id: string; name: string }>>([]);
  useEffect(() => {
    listDepartments({ pageSize: 200, status: 'active' }).then((result) => setDepartments(result.items)).catch(() => undefined);
  }, []);
  return (
    <div className="an-rfl">
      <div className="ds-fld">
        <label className="an-rfl__label">
          <span>{t('admin.reportsPage.periodLabel')}</span>
          <select className="lr-input" onChange={(event) => onConfig(withPeriod(config, event.target.value as ReportPeriod))} value={config.period}>
            {PERIODS.map((period) => <option key={period} value={period}>{t(`admin.reportsPage.period.${period}`)}</option>)}
          </select>
        </label>
        {config.period === 'custom' && (
          <span className="an-range">
            <input aria-label={t('admin.reportsPage.periodFrom')} className="lr-input" onChange={(event) => onConfig({ ...config, from: event.target.value || undefined })} type="date" value={config.from ?? ''} />
            <input aria-label={t('admin.reportsPage.periodTo')} className="lr-input" onChange={(event) => onConfig({ ...config, to: event.target.value || undefined })} type="date" value={config.to ?? ''} />
          </span>
        )}
      </div>
      <label className="ds-fld">
        <span>{t('admin.reportsPage.filter.department')}</span>
        <select className="lr-input" onChange={(event) => onConfig({ ...config, departmentId: event.target.value || undefined })} value={config.departmentId ?? ''}>
          <option value="">{t('admin.reportsPage.allDepartments')}</option>
          {departments.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>
      <div className="ds-fld">
        <span>{t('admin.reportsPage.format')}</span>
        <Segmented label={t('admin.reportsPage.format')} onChange={(item: ReportFormat) => onFormat(item)} options={REPORT_FORMATS.map((item) => ({ value: item, label: FORMAT_LABELS[item] }))} value={format} />
      </div>
    </div>
  );
}

/** How many rows the file will hold with the present choices; null while counting or when the choices are unfinished. */
function useRowCount(kind: string, config: ReportConfig) {
  const { i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? i18n.language ?? 'en').slice(0, 2);
  const [rows, setRows] = useState<number | null>(null);
  const key = JSON.stringify(config);
  useEffect(() => {
    setRows(null);
    if (periodProblem(config)) return undefined;
    const controller = new AbortController();
    runReport(kind, config, lang, controller.signal).then((table) => setRows(table.rows.length)).catch(() => undefined);
    return () => controller.abort();
    // `key` stands for the whole config.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, kind, lang]);
  return rows;
}

/** The window of a ready report: period, department, file and columns (reference `dlg-rbuild`). */
export function BuildWindow({ template, onClose, onMake, onSave, hidden }: Props) {
  const { t } = useTranslation();
  const [config, setConfig] = useState<ReportConfig>({ period: '30' });
  const [format, setFormat] = useState<ReportFormat>('csv');
  const picked = config.columns ?? template.columns.filter((column) => column.defaultOn).map((column) => column.key);
  const effective: ReportConfig = { ...config, columns: picked };
  const rows = useRowCount(template.id, effective);
  const blocked = picked.length === 0 || periodProblem(config) !== null;
  return (
    <WindowFrame
      footer={<>
        <Button onClick={onClose} type="button" variant="secondary">{t('common.cancel', 'Cancel')}</Button>
        <Button disabled={blocked} onClick={() => onSave({ ...effective, format })} type="button" variant="secondary"><LineIcon name="save" size={16} /> {t('admin.reportsPage.saveReport')}</Button>
        <Button disabled={blocked} onClick={() => onMake(effective, format)} type="button"><LineIcon name="play" size={16} /> {t('admin.reportsPage.make')}</Button>
      </>}
      onClose={onClose}
      open={!hidden}
      startOnButton
      title={template.title}
      wide
    >
      <p className="ds-msg">{template.description}</p>
      <Fields config={config} format={format} onConfig={setConfig} onFormat={setFormat} />
      <fieldset className="an-checks an-dchk">
        <legend>{t('admin.reportsPage.columns')}</legend>
        {template.columns.map((column) => (
          <label key={column.key}>
            <input checked={picked.includes(column.key)} onChange={() => setConfig({ ...config, columns: picked.includes(column.key) ? picked.filter((item) => item !== column.key) : [...picked, column.key] })} type="checkbox" />
            {column.label}
          </label>
        ))}
      </fieldset>
      <p className={blocked ? 'an-hint' : 'an-ok an-ok--sum'} role="status">
        {!blocked && rows !== null && <LineIcon name="check" size={16} />}
        <span>{blocked ? t('admin.reportsPage.noColumns') : rows === null ? t('admin.reportsPage.loading') : t('admin.reportsPage.willHold', { rows: t('admin.reportsPage.rowCount', { count: rows }), columns: t('admin.reportsPage.columnCount', { count: picked.length }) })}</span>
      </p>
    </WindowFrame>
  );
}
