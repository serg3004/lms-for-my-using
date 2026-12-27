import { useTranslation } from 'react-i18next';

import type { FieldLanguage, UserFieldDefinition } from '../../shared/api/userFields.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { fieldLabel, optionLabel } from './model.js';

type Props = {
  fields: UserFieldDefinition[];
  language: FieldLanguage;
  onOpen: (field: UserFieldDefinition) => void;
  onRequired: (field: UserFieldDefinition) => void;
  onFilter: (field: UserFieldDefinition) => void;
  onRemove: (field: UserFieldDefinition) => void;
};

/** The fields of the organization; a press on a name opens all its settings. */
export function FieldsTable({ fields, language, onOpen, onRequired, onFilter, onRemove }: Props) {
  const { t } = useTranslation();
  return (
    <div aria-label={t('userFields.title')} className="admin-table-wrap og-fields" role="region" tabIndex={0}>
      <table className="rp-table">
        <thead>
          <tr>
            <th scope="col">{t('org.card.name')}</th><th scope="col">{t('userFields.colType')}</th>
            <th scope="col">{t('org.fields.required')}</th><th scope="col">{t('org.fields.inFilters')}</th><th aria-label={t('org.rules.actions')} scope="col" />
          </tr>
        </thead>
        <tbody>
          {fields.map((field) => {
            const name = fieldLabel(field, language);
            const values = (field.options ?? []).filter((option) => !option.archived).map((option) => optionLabel(option, language)).join(', ');
            return (
              <tr key={field.key}>
                <th scope="row">
                  <button className="og-link" onClick={() => onOpen(field)} type="button">{name}</button>
                  {values ? <small>{values}</small> : null}
                </th>
                <td>{t(`userFields.types.${field.type}`)}</td>
                <td><input aria-label={t('org.fields.requiredOf', { name })} checked={field.required} className="admin-switch" onChange={() => onRequired(field)} role="switch" type="checkbox" /></td>
                <td><input aria-label={t('org.fields.inFiltersOf', { name })} checked={field.inFilters !== false} className="admin-switch" onChange={() => onFilter(field)} role="switch" type="checkbox" /></td>
                <td className="og-rules__actions"><button aria-label={t('org.fields.removeOf', { name })} className="ds-button ds-button--secondary ds-button--sm" onClick={() => onRemove(field)} type="button"><LineIcon name="trash" size={16} /></button></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
