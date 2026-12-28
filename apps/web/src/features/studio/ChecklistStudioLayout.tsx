import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { plainText } from '@lms/shared/rich-text';

import type { ChecklistItemGroup, ChecklistItemSummary } from '../../shared/api/types.js';
import { focusNameField } from '../admin-checklists/InlineNameField.js';
import { StudioAddPanel } from './StudioAddPanel.js';
import './studio.css';

type Props = {
  disabled: boolean;
  groups: ChecklistItemGroup[];
  items: ChecklistItemSummary[];
  onAddItem: (patch?: { photoRequired?: boolean; noteRequired?: boolean }) => void;
  onAddSection: () => void;
  children: ReactNode;
};

/** The checklist editor of the studio: the panel «add, often needed, structure» to the left of the sheet. */
export function ChecklistStudioLayout({ disabled, groups, items, onAddItem, onAddSection, children }: Props) {
  const { t } = useTranslation();
  const row = (item: ChecklistItemSummary, index: number) => ({ key: item.id, label: plainText(item.text), mark: String(index + 1), current: false, onSelect: () => focusNameField(`item-text-${item.id}`) });
  const inGroup = (groupId: string) => items.filter((item) => item.groupId === groupId);
  const loose = items.filter((item) => !groups.some((group) => group.id === item.groupId));
  const structure = [
    ...loose.map(row),
    ...groups.flatMap((group) => [
      { key: group.id, label: plainText(group.title), mark: '§', current: false, onSelect: () => focusNameField(`group-title-${group.id}`) },
      ...inGroup(group.id).map(row),
    ]),
  ];
  const quick = [
    { key: 'item', label: t('studio.item'), onClick: () => onAddItem() },
    { key: 'photo', label: t('studio.itemPhoto'), onClick: () => onAddItem({ photoRequired: true }) },
    { key: 'note', label: t('studio.itemNote'), onClick: () => onAddItem({ noteRequired: true }) },
    { key: 'section', label: t('studio.section'), onClick: onAddSection },
  ];
  return <div className="studio-layout">
    <aside aria-label={t('studio.panel')}><StudioAddPanel addLabel={t('studio.addItem')} disabled={disabled} onAdd={() => onAddItem()} quick={quick} structure={structure} /></aside>
    <div className="admin-builder__column">{children}</div>
  </div>;
}
