import { useTranslation } from 'react-i18next';

import type { FieldLanguage, UserFieldDefinition } from '../../shared/api/userFields.js';
import { Button, StatusBadge } from '../../shared/ui.js';
import { fieldLabel } from './model.js';

type Props = {
  fields: UserFieldDefinition[];
  language: FieldLanguage;
  showArchived: boolean;
  onShowArchived: (value: boolean) => void;
  onTemplate: () => void;
  onMove: (field: UserFieldDefinition, delta: -1 | 1) => void;
  onRestore: (field: UserFieldDefinition) => void;
  onDelete: (field: UserFieldDefinition) => void;
};

/** Order, keys, access, the archive and the ready-made set. */
export function FieldExtras({ fields, language, showArchived, onShowArchived, onTemplate, onMove, onRestore, onDelete }: Props) {
  const { t } = useTranslation();
  const active = fields.filter((field) => !field.archived);
  const rules = (field: UserFieldDefinition) => [field.unique && t('userFields.uniqueShort'), field.searchable && t('userFields.searchableShort')].filter(Boolean).join(', ');
  const access = (field: UserFieldDefinition) => (['manager', 'self'] as const)
    .map((viewer) => (field.visibleTo.includes(viewer) ? `${t(`userFields.who.${viewer}`)}: ${field.editableBy.includes(viewer) ? t('userFields.accessEdit') : t('userFields.accessSee')}` : null))
    .filter(Boolean).join('; ') || t('userFields.adminOnly');

  return (
    <details className="og-more hd-card og-pad">
      <summary>{t('org.more.title')}</summary>
      <div className="og-body" style={{ padding: 0 }}>
        <p className="og-muted">{t('userFields.intro')}</p>
        <div className="og-actions">
          <Button onClick={onTemplate} size="sm" type="button" variant="secondary">{t('userFields.template')}</Button>
          <label className="og-check"><input checked={showArchived} onChange={(event) => onShowArchived(event.target.checked)} type="checkbox" />{t('userFields.showArchived')}</label>
        </div>
        <ul className="og-people">
          {fields.map((field) => {
            const at = active.indexOf(field);
            const name = fieldLabel(field, language);
            return (
              <li key={field.key}>
                <div>
                  <b>{name}</b> {field.archived ? <StatusBadge tone="neutral">{t('userFields.archivedBadge')}</StatusBadge> : null}
                  <small><code>{field.key}</code>{rules(field) ? ` · ${rules(field)}` : ''} · {access(field)} · {t('org.fields.filled', { total: field.valueCount ?? 0 })}</small>
                </div>
                {field.archived ? <>
                  <Button onClick={() => onRestore(field)} size="sm" type="button" variant="secondary">{t('userFields.restore')}</Button>
                  <Button onClick={() => onDelete(field)} size="sm" type="button" variant="danger">{t('userFields.delete')}</Button>
                </> : <>
                  <button aria-label={`${t('userFields.moveUp')}: ${name}`} className="ds-button ds-button--secondary ds-button--sm" disabled={at <= 0} onClick={() => onMove(field, -1)} type="button">↑</button>
                  <button aria-label={`${t('userFields.moveDown')}: ${name}`} className="ds-button ds-button--secondary ds-button--sm" disabled={at < 0 || at >= active.length - 1} onClick={() => onMove(field, 1)} type="button">↓</button>
                </>}
              </li>
            );
          })}
        </ul>
      </div>
    </details>
  );
}
