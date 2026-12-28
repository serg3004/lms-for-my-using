import { useTranslation } from 'react-i18next';

import { usePageActions } from '../../shared/shell/pageActions.js';

type QuickItem = { key: string; label: string; onClick: () => void };

type Props = {
  addLabel: string;
  disabled: boolean;
  onAdd: () => void;
  /** «Often needed»: one click adds the element at the end. */
  quick: QuickItem[];
  /** The outline of what is on the page. */
  structure: Array<{ key: string; label: string; current: boolean; onSelect: () => void; mark?: string }>;
};

/** «Often needed»: the chips of the frequent elements. */
export function StudioQuick({ items, disabled = false }: { items: QuickItem[]; disabled?: boolean }) {
  const { t } = useTranslation();
  usePageActions(disabled ? [] : items.map((item) => ({ key: `add-${item.key}`, label: `${t('studio.add')}: ${item.label}`, run: item.onClick })));
  return <>
    <h3 className="studio-quick-title">{t('studio.quick')}</h3>
    <div className="studio-chips">{items.map((item) => <button key={item.key} type="button" disabled={disabled} onClick={item.onClick}>{item.label}</button>)}</div>
  </>;
}

/** The left panel of a studio editor: add, the frequent elements and the structure. */
export function StudioAddPanel({ addLabel, disabled, onAdd, quick, structure }: Props) {
  const { t } = useTranslation();
  usePageActions(disabled ? [] : [{ key: 'add', label: addLabel, run: onAdd }]);
  return <div className="studio-add">
    <button className="studio-add-main" type="button" disabled={disabled} onClick={onAdd}><span aria-hidden="true">+</span>{addLabel}</button>
    <StudioQuick items={quick} disabled={disabled} />
    {structure.length > 0 && <>
      <h3>{t('studio.structure')}</h3>
      <ol className="studio-outline">{structure.map((item, index) => <li key={item.key}>
        <button type="button" aria-current={item.current ? 'true' : undefined} onClick={item.onSelect}><span aria-hidden="true">{item.mark ?? index + 1}</span><bdi>{item.label}</bdi></button>
      </li>)}</ol>
    </>}
  </div>;
}
