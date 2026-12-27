import { useTranslation } from 'react-i18next';

import type { ReportConfig, ReportFormat, SavedReport, TemplateInfo } from '../../shared/api/reportLibrary.js';
import { NameWindow } from '../../shared/nameWindow.js';
import { BuildWindow } from './BuildWindow.js';
import { ResultWindow, type MadeReport } from './ResultWindow.js';
import { ScheduleWindow, type ScheduleStart } from './ScheduleWindow.js';

/** The window that is open over the page of reports (one at a time, except naming a report over its settings). */
export type ReportWindow =
  | { type: 'build'; template: TemplateInfo; save?: ReportConfig }
  | { type: 'result'; made: MadeReport }
  | { type: 'schedule'; start: ScheduleStart }
  | { type: 'rename'; item: SavedReport };

type Props = {
  current: ReportWindow | null;
  templates: TemplateInfo[];
  kindTitle: (kind: string) => string;
  open: (next: ReportWindow | null) => void;
  onMake: (kind: string, config: ReportConfig, format: ReportFormat) => void;
  onSaveReport: (name: string, kind: string, config: ReportConfig) => void;
  onRename: (item: SavedReport, name: string) => void;
  onScheduled: () => void;
};

export function ReportWindows({ current, templates, kindTitle, open, onMake, onSaveReport, onRename, onScheduled }: Props) {
  const { t } = useTranslation();
  if (!current) return null;
  if (current.type === 'result') return <ResultWindow made={current.made} onClose={() => open(null)} />;
  if (current.type === 'schedule') return <ScheduleWindow kindTitle={kindTitle} onClose={() => open(null)} onDone={onScheduled} start={current.start} templates={templates} />;
  if (current.type === 'rename') {
    return <NameWindow initial={current.item.name} label={t('admin.reportsPage.reportName')} onClose={() => open(null)} onSave={(name) => { onRename(current.item, name); open(null); }} required={t('admin.reportsPage.reportNameRequired')} saveLabel={t('admin.reportsPage.save')} title={t('admin.reportsPage.rename')} />;
  }
  const { template, save } = current;
  return (
    <>
      <BuildWindow hidden={Boolean(save)} onClose={() => open(null)} onMake={(config, format) => onMake(template.id, config, format)} onSave={(config) => open({ type: 'build', template, save: config })} template={template} />
      {save && <NameWindow initial={template.title} label={t('admin.reportsPage.reportName')} onClose={() => open({ type: 'build', template })} onSave={(name) => { onSaveReport(name, template.id, save); open({ type: 'build', template }); }} required={t('admin.reportsPage.reportNameRequired')} saveLabel={t('admin.reportsPage.save')} title={t('admin.reportsPage.saveReport')} />}
    </>
  );
}
