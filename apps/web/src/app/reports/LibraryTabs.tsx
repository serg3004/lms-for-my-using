import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import type { ReportConfig, ReportRunItem, ReportScheduleItem, SavedReport, TemplateInfo } from '../../shared/api/reportLibrary.js';
import { formatDate } from '../../shared/formatDate.js';
import { LineIcon, type LineIconName } from '../../shared/lineIcons.js';
import { formatAgo } from '../../shared/relativeTime.js';
import { Button, EmptyState, TableWrap } from '../../shared/ui.js';
import { FORMAT_LABELS } from './model.js';

/** The name of a kind of report: a ready report by its title, the analysis of progress by its own words. */
export function useKindTitle(templates: TemplateInfo[]) {
  const { t } = useTranslation();
  return (kind: string) => (kind === 'progress' ? t('admin.reportsPage.kindProgress') : templates.find((item) => item.id === kind)?.title ?? kind);
}

const formatLabel = (format: string | undefined) => FORMAT_LABELS[(format ?? 'csv') as keyof typeof FORMAT_LABELS] ?? format;
const periodLabel = (t: (key: string) => string, config: ReportConfig) => t(`admin.reportsPage.period.${config.period}`);

function IconButton({ icon, label, onClick, danger }: { icon: LineIconName; label: string; onClick: () => void; danger?: boolean }) {
  return <button aria-label={label} className={danger ? 'an-icon is-danger' : 'an-icon'} onClick={onClick} title={label} type="button"><LineIcon name={icon} size={16} /></button>;
}

function Frame({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <section className="an-card an-table">
      <TableWrap>
        <table className="ds-data-table">
          <thead><tr>{head.map((label) => <th key={label} scope="col">{label}</th>)}<td /></tr></thead>
          <tbody>{children}</tbody>
        </table>
      </TableWrap>
    </section>
  );
}

type SavedProps = {
  items: SavedReport[];
  templates: TemplateInfo[];
  onMake: (item: SavedReport) => void;
  onRename: (item: SavedReport) => void;
  onSchedule: (item: SavedReport) => void;
  onDelete: (item: SavedReport) => void;
};

/** «Сохранённые»: ready reports with their settings, the person's own. */
export function SavedTab({ items, templates, onMake, onRename, onSchedule, onDelete }: SavedProps) {
  const { t } = useTranslation();
  const title = useKindTitle(templates);
  if (items.length === 0) return <EmptyState message={t('admin.reportsPage.savedEmptyMessage')} title={t('admin.reportsPage.savedEmpty')} />;
  return (
    <Frame head={[t('admin.reportsPage.name'), t('admin.reportsPage.kind'), t('admin.reportsPage.periodLabel'), t('admin.reportsPage.format')]}>
      {items.map((item) => (
        <tr key={item.id}>
          <td><b>{item.name}</b></td>
          <td>{title(item.kind)}</td>
          <td>{periodLabel(t, item.config)}</td>
          <td><span className="an-tag">{formatLabel(item.config.format)}</span></td>
          <td>
            <div className="an-actions">
              <Button onClick={() => onMake(item)} size="sm" type="button"><LineIcon name="play" size={14} /> {t('admin.reportsPage.make')}</Button>
              <IconButton icon="clock" label={t('admin.reportsPage.schedule')} onClick={() => onSchedule(item)} />
              <IconButton icon="pen" label={t('admin.reportsPage.rename')} onClick={() => onRename(item)} />
              <IconButton danger icon="trash" label={t('admin.reportsPage.delete')} onClick={() => onDelete(item)} />
            </div>
          </td>
        </tr>
      ))}
    </Frame>
  );
}

type SchedulesProps = {
  items: ReportScheduleItem[];
  templates: TemplateInfo[];
  onToggle: (item: ReportScheduleItem) => void;
  onSend: (item: ReportScheduleItem) => void;
  onEdit: (item: ReportScheduleItem) => void;
  onDelete: (item: ReportScheduleItem) => void;
};

const recipientsOf = (item: ReportScheduleItem) => [...(item.recipientEmail ? [item.recipientEmail] : []), ...item.recipients.map((person) => person.name)].join(', ') || '—';

/** «Расписание»: what is sent, when and to whom. */
export function SchedulesTab({ items, templates, onToggle, onSend, onEdit, onDelete }: SchedulesProps) {
  const { t } = useTranslation();
  const title = useKindTitle(templates);
  if (items.length === 0) return <EmptyState message={t('admin.reportsPage.schedulesEmptyMessage')} title={t('admin.reportsPage.schedulesEmpty')} />;
  return (
    <Frame head={[t('admin.reportsPage.kind'), t('admin.reportsPage.colWhen'), t('admin.reportsPage.colTo'), t('admin.reportsPage.format'), t('admin.reportsPage.colOn')]}>
      {items.map((item) => (
        <tr key={item.id}>
          <td><b>{item.name}</b><br /><small>{title(item.kind)}</small></td>
          <td>{t(`admin.reportsPage.sendTime.${item.frequency}`)}</td>
          <td>{recipientsOf(item)}</td>
          <td><span className="an-tag">{formatLabel(item.format)}</span></td>
          <td>
            <label className="an-switch">
              <input aria-label={t('admin.reportsPage.enabledFor', { name: item.name })} checked={item.enabled} onChange={() => onToggle(item)} role="switch" type="checkbox" />
              <i aria-hidden="true" />
            </label>
          </td>
          <td>
            <div className="an-actions">
              <Button onClick={() => onSend(item)} size="sm" type="button" variant="secondary"><LineIcon name="send" size={14} /> {t('admin.reportsPage.sendNow')}</Button>
              <IconButton icon="pen" label={t('admin.reportsPage.edit')} onClick={() => onEdit(item)} />
              <IconButton danger icon="trash" label={t('admin.reportsPage.delete')} onClick={() => onDelete(item)} />
            </div>
          </td>
        </tr>
      ))}
    </Frame>
  );
}

/** «История выгрузок»: the last made reports; «Повторить» makes the same one again. */
export function HistoryTab({ items, onRepeat }: { items: ReportRunItem[]; onRepeat: (item: ReportRunItem) => void }) {
  const { t, i18n } = useTranslation();
  if (items.length === 0) return <EmptyState message={t('admin.reportsPage.historyEmptyMessage')} title={t('admin.reportsPage.historyEmpty')} />;
  return (
    <Frame head={[t('admin.reportsPage.kind'), t('admin.reportsPage.colWhen'), t('admin.reportsPage.rows'), t('admin.reportsPage.format'), t('admin.reportsPage.by')]}>
      {items.map((item) => (
        <tr key={item.id}>
          <td><b>{item.name}</b></td>
          <td title={formatDate(item.at, i18n.language, { dateStyle: 'medium', timeStyle: 'short' })}>{formatAgo(item.at, i18n.language)}</td>
          <td>{item.rowCount}</td>
          <td><span className="an-tag">{formatLabel(item.format)}</span></td>
          <td>{item.trigger === 'schedule' ? t('admin.reportsPage.bySchedule') : item.by ?? '—'}</td>
          <td><Button onClick={() => onRepeat(item)} size="sm" type="button" variant="secondary"><LineIcon name="refresh" size={14} /> {t('admin.reportsPage.repeat')}</Button></td>
        </tr>
      ))}
    </Frame>
  );
}
