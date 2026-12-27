import { useTranslation } from 'react-i18next';

import type { Workplace } from '../../shared/api/workplaces.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { Button, PageState } from '../../shared/ui.js';
import type { AsyncDataState } from '../../shared/asyncData.js';
import { kindLabel } from './WorkplaceDialogs.js';
import { WorkplaceQr } from './WorkplaceQr.js';

type Acts = {
  canEdit: boolean;
  onScan: (item: Workplace) => void;
  onEdit: (item: Workplace) => void;
  onRemove: (item: Workplace) => void;
  onDownload: (item: Workplace) => void;
};

function EditButtons({ item, onEdit, onRemove }: { item: Workplace; onEdit: (item: Workplace) => void; onRemove: (item: Workplace) => void }) {
  const { t } = useTranslation();
  return (
    <>
      <Button className="lr-btn" onClick={() => onEdit(item)} size="sm" type="button" variant="secondary"><LineIcon name="pen" size={16} />{t('admin.workplaces.edit', 'Edit')}</Button>
      <button aria-label={t('admin.workplaces.deleteLabel', 'Delete the code: {{name}}', { name: item.name })} className="lr-iconbtn" onClick={() => onRemove(item)} type="button"><LineIcon name="trash" size={18} /></button>
    </>
  );
}

function Card({ item, canEdit, onScan, onEdit, onRemove, onDownload }: Acts & { item: Workplace }) {
  const { t } = useTranslation();
  const download = t('admin.workplaces.download', 'Download PNG');
  return (
    <li className="wp-card">
      <button aria-label={`${download}: ${item.name}`} className="wp-card__qr" onClick={() => onDownload(item)} title={download} type="button">
        <WorkplaceQr label={t('admin.workplaces.qrLabel', 'QR code: {{name}}', { name: item.name })} size={150} workplace={item} />
      </button>
      <div className="wp-card__body">
        <h2>{item.name}</h2>
        <small>{item.departmentName ?? '—'}</small>
        <p className="wp-of">{kindLabel(t, item.kind)}: <b>{item.targetTitle ?? t('admin.workplaces.missing', 'The object was deleted')}</b></p>
        <div className="wp-card__acts">
          <Button className="lr-btn" onClick={() => onScan(item)} size="sm" type="button"><LineIcon name="camera" size={16} />{t('admin.workplaces.checkScan', 'Check the scan')}</Button>
          {canEdit ? <EditButtons item={item} onEdit={onEdit} onRemove={onRemove} /> : null}
        </div>
      </div>
    </li>
  );
}

/** The cards of the codes, or why there are none yet. */
export function WorkplaceCards({ state, items, onCreate, ...acts }: Acts & { state: AsyncDataState<Workplace[]>; items: Workplace[]; onCreate: () => void }) {
  const { t } = useTranslation();
  if (state.status === 'loading') return <PageState message={t('admin.workplaces.loading', 'Loading the codes...')} variant="loading" />;
  if (state.status !== 'loaded') return <PageState message={state.status === 'notFound' ? '' : state.message} title={t('admin.workplaces.title', 'Workplace QR codes')} variant="error" />;
  if (items.length === 0) {
    return (
      <section className="es-card wp-empty">
        <LineIcon name="grid" size={28} />
        <h2>{t('admin.workplaces.emptyTitle', 'There are no workplace codes yet')}</h2>
        <p className="hm-muted">{t('admin.workplaces.emptyText', 'Create a code and stick it at the workplace.')}</p>
        {acts.canEdit ? <Button onClick={onCreate} type="button">{t('admin.workplaces.newButton', 'New code')}</Button> : null}
      </section>
    );
  }
  return <ul className="wp-grid">{items.map((item) => <Card item={item} key={item.id} {...acts} />)}</ul>;
}

/** Places of the check map that need no code: a folded list under the codes. */
export function MapPoints({ points, canEdit, onEdit, onRemove }: Pick<Acts, 'canEdit' | 'onEdit' | 'onRemove'> & { points: Workplace[] }) {
  const { t } = useTranslation();
  if (points.length === 0) return null;
  return (
    <details className="wp-points">
      <summary>{t('admin.workplaces.mapPoints', 'Points of the check map without a code ({{n}})', { n: points.length })}</summary>
      <ul>
        {points.map((item) => (
          <li key={item.id}>
            <span><b>{item.name}</b><small>{item.targetTitle ?? t('admin.workplaces.missing', 'The object was deleted')}</small></span>
            {canEdit ? <EditButtons item={item} onEdit={onEdit} onRemove={onRemove} /> : null}
          </li>
        ))}
      </ul>
    </details>
  );
}
