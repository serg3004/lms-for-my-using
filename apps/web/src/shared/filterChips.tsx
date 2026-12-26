import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { Menu } from './ui.js';

/** One filter a list can offer: the person adds it from the «Add filter» menu and it becomes a removable chip. */
export type FilterDefinition = {
  key: string;
  label: string;
  /** Options of a select filter; without them the chip holds a text field. */
  options?: readonly { value: string; label: string }[];
  type?: 'select' | 'text' | 'date';
};

type FilterChipsProps = {
  filters: readonly FilterDefinition[];
  /** Keys of the filters shown as chips, in the order they were added. */
  active: readonly string[];
  values: Readonly<Record<string, string>>;
  onAdd: (key: string) => void;
  onRemove: (key: string) => void;
  onChange: (key: string, value: string) => void;
  onClear?: () => void;
  /** Always-present controls placed in the same row (period, export…). */
  extra?: ReactNode;
  /** The face of the «Add filter» button when it differs from the plain «+» one. */
  addLabel?: ReactNode;
};

/**
 * Stage 27.3: the filter row of the reference. «Add filter» opens a menu with the filters not yet used; each chosen
 * filter is a chip with its own control and a remove button. The state lives with the caller (so a list can keep it in
 * the URL or in a saved view); this component only draws it and reports changes.
 */
export function FilterChips({ filters, active, values, onAdd, onRemove, onChange, onClear, extra, addLabel }: FilterChipsProps) {
  const { t } = useTranslation();
  const available = filters.filter((filter) => !active.includes(filter.key));
  return (
    <div aria-label={t('common.filters.label', 'Filters')} className="filter-chips" role="group">
      <Menu label={addLabel ?? `+ ${t('common.filters.add', 'Add filter')}`}>
        {available.length === 0
          ? <div className="filter-chips__none" role="presentation">{t('common.filters.none', 'All filters are in use')}</div>
          : available.map((filter) => (
            <button key={filter.key} onClick={() => onAdd(filter.key)} role="menuitem" type="button">{filter.label}</button>
          ))}
      </Menu>
      {active.map((key) => {
        const filter = filters.find((item) => item.key === key);
        if (!filter) return null;
        const value = values[key] ?? '';
        return (
          <span className="filter-chips__chip" key={key}>
            <span className="filter-chips__name">{filter.label}</span>
            {filter.options
              ? (
                <select aria-label={filter.label} onChange={(event) => onChange(key, event.target.value)} value={value}>
                  <option value="">{t('common.filters.any', 'Any')}</option>
                  {filter.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              )
              : <input aria-label={filter.label} onChange={(event) => onChange(key, event.target.value)} type={filter.type === 'date' ? 'date' : 'text'} value={value} />}
            <button aria-label={t('common.filters.remove', 'Remove filter: {{name}}', { name: filter.label })} className="filter-chips__remove" onClick={() => onRemove(key)} type="button">×</button>
          </span>
        );
      })}
      {extra}
      {active.length > 0 && onClear ? <button className="filter-chips__clear" onClick={onClear} type="button">{t('common.filters.clear', 'Reset filters')}</button> : null}
    </div>
  );
}
