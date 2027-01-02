import type { TFunction } from 'i18next';

import type { ChecklistScaleSummary } from '../../shared/api/types.js';
import { Button } from '../../shared/ui.js';
import { SCALE_LEVEL_COLORS } from './domain.js';

type Actions = {
  onOpen: (scale: ChecklistScaleSummary) => void;
  onArchive: (id: string) => void;
  onDelete: (scale: ChecklistScaleSummary) => void;
  t: TFunction;
};

function ScaleItem({ scale, onOpen, onArchive, onDelete, t }: Actions & { scale: ChecklistScaleSummary }) {
  return (
    <li>
      <div>
        <b>{scale.name}</b>
        <span className="admin-form__hint">
          {' '}{t('admin.checklists.scaleManager.levelsCount', '{{count}} levels', { count: scale.levels.length })}
          {scale.levels.map((level) => (
            <span aria-hidden="true" key={level.value} style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 2, marginLeft: 4, background: level.color ?? SCALE_LEVEL_COLORS.partial }} />
          ))}
          {scale.isDefault ? ` · 🔒 ${t('admin.checklists.scaleManager.defaultBadge', 'Default')}` : ''}
          {scale.inUse ? ` · ${t('admin.checklists.scaleManager.usedBadge', 'In use')}` : ''}
          {scale.status === 'archived' ? ` · ${t('admin.checklists.scaleManager.archived', 'Archived')}` : ''}
        </span>
      </div>
      <Button aria-label={`${scale.isDefault || scale.status === 'archived' ? t('admin.checklists.scaleManager.view', 'View') : t('admin.checklists.scaleManager.edit', 'Edit')}: ${scale.name}`} onClick={() => onOpen(scale)} type="button" variant="secondary">
        {scale.isDefault || scale.status === 'archived' ? t('admin.checklists.scaleManager.view', 'View') : t('admin.checklists.scaleManager.edit', 'Edit')}
      </Button>
      {!scale.isDefault && scale.status !== 'archived' && (
        <Button onClick={() => onArchive(scale.id)} type="button" variant="secondary">
          {t('admin.checklists.scaleManager.archive', 'Archive')}
        </Button>
      )}
      {!scale.isDefault && (
        <Button onClick={() => onDelete(scale)} type="button" variant="secondary">
          {t('admin.checklists.scaleManager.delete', 'Delete')}
        </Button>
      )}
    </li>
  );
}

export function ScaleList({ scales, ...actions }: Actions & { scales: ChecklistScaleSummary[] }) {
  return (
    <ul className="admin-checklist-instances">
      {scales.map((scale) => <ScaleItem key={scale.id} scale={scale} {...actions} />)}
    </ul>
  );
}
