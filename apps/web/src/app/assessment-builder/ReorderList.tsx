import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../../shared/ui.js';
import { moveEditorItem } from './editorModel.js';

export const ASSESSMENT_DRAG_TYPE = 'application/x-lms-assessment-item';

export function ReorderList<T extends { id: string }>({ items, onChange, children }: {
  items: T[];
  onChange: (items: T[]) => void;
  children: (item: T, index: number, reorder: ReactNode) => ReactNode;
}) {
  const { t } = useTranslation();
  return <ol className="assessment-editor-list">
    {items.map((item, index) => <li key={item.id}
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes(ASSESSMENT_DRAG_TYPE)) event.preventDefault();
      }}
      onDrop={(event) => {
        const id = event.dataTransfer.getData(ASSESSMENT_DRAG_TYPE);
        if (!items.some((candidate) => candidate.id === id)) return;
        event.preventDefault();
        event.stopPropagation();
        onChange(moveEditorItem(items, id, index));
      }}>
      {children(item, index, <>
        <span draggable aria-hidden="true" className="assessment-editor-grip"
          onDragStart={(event) => {
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData(ASSESSMENT_DRAG_TYPE, item.id);
          }}>⠿</span>
        <Button type="button" size="sm" variant="secondary" aria-label={t('admin.assessmentBuilder.editor.moveUp', { number: index + 1 })}
          disabled={index === 0} onClick={() => onChange(moveEditorItem(items, item.id, index - 1))}>↑</Button>
        <Button type="button" size="sm" variant="secondary" aria-label={t('admin.assessmentBuilder.editor.moveDown', { number: index + 1 })}
          disabled={index === items.length - 1} onClick={() => onChange(moveEditorItem(items, item.id, index + 1))}>↓</Button>
      </>)}
    </li>)}
  </ol>;
}
