import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { SavedBuilderReport } from '../../shared/api/analytics.js';
import { ConfirmDialog } from '../../shared/adminPage.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { Button } from '../../shared/ui.js';
import { CHART_ICONS } from './BuilderControls.js';

type Props = { items: SavedBuilderReport[]; onOpen: (item: SavedBuilderReport) => void; onDelete: (item: SavedBuilderReport) => void };

/** «Сохранённые отчёты» under the builder. */
export function SavedReports({ items, onOpen, onDelete }: Props) {
  const { t } = useTranslation();
  const [doomed, setDoomed] = useState<SavedBuilderReport | null>(null);
  return (
    <section className="an-card an-saved">
      <header>
        <h2>{t('analytics.saved.title')}</h2>
        <small>{items.length ? t('analytics.saved.count', { count: items.length }) : t('analytics.saved.none')}</small>
      </header>
      {items.length === 0 ? <p className="an-empty">{t('analytics.saved.empty')}</p> : (
        <ul>
          {items.map((item) => (
            <li key={item.id}>
              <span aria-hidden="true"><LineIcon name={CHART_ICONS[item.config.chart]} size={18} /></span>
              <div><b>{item.name}</b><small>{t(`analytics.ds.${item.config.ds}`)} · {t(`analytics.measure.${item.config.ds}.${item.config.measure}`)}</small></div>
              <Button onClick={() => onOpen(item)} size="sm" type="button" variant="secondary">{t('analytics.saved.open')}</Button>
              <button aria-label={t('analytics.saved.delete')} className="an-icon is-danger" onClick={() => setDoomed(item)} type="button"><LineIcon name="trash" size={16} /></button>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        cancelLabel={t('common.cancel', 'Cancel')}
        confirmLabel={t('analytics.boards.remove')}
        message={t('analytics.saved.deleteText', { name: doomed?.name ?? '' })}
        onCancel={() => setDoomed(null)}
        onConfirm={() => { if (doomed) onDelete(doomed); setDoomed(null); }}
        open={doomed !== null}
        title={t('analytics.saved.deleteTitle')}
        variant="danger"
      />
    </section>
  );
}
