import { closestCenter, DndContext, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { KeyboardEvent, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { moveItem } from './model.js';

type Item = { key: string };

export function reorder<T extends Item>(items: T[], key: string, destination: string | number): T[] {
  const index = items.findIndex((item) => item.key === key);
  const delta = typeof destination === 'number' ? destination : items.findIndex((item) => item.key === destination) - index;
  return index < 0 ? items : moveItem(items, index, delta);
}

export function EditorSort({ items, onMove, children }: { items: Item[]; onMove: (key: string, destination: string) => void; children: ReactNode }) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const { t } = useTranslation();
  return <DndContext sensors={sensors} collisionDetection={closestCenter}
    accessibility={{
      screenReaderInstructions: { draggable: t('longreadCanvas.dragHelp') },
      announcements: {
        onDragStart: () => undefined,
        onDragOver: () => undefined,
        onDragCancel: () => undefined,
        onDragEnd: ({ active, over }) => over && active.id !== over.id ? t('longreadCanvas.moved', { number: items.findIndex((item) => item.key === over.id) + 1 }) : undefined,
      },
    }}
    onDragEnd={({ active, over }) => { if (over && active.id !== over.id) onMove(String(active.id), String(over.id)); }}>
    <SortableContext items={items.map((item) => item.key)} strategy={verticalListSortingStrategy}>{children}</SortableContext>
  </DndContext>;
}

export function SortableRow({ as: Tag, itemKey, label, dragLabel, className, onMove, children }: {
  as: 'li' | 'article'; itemKey: string; label: string; dragLabel?: string; className: string;
  onMove: (key: string, delta: number) => void; children: (handle: ReactNode) => ReactNode;
}) {
  const { attributes, listeners, setActivatorNodeRef, setNodeRef, transform, transition, isDragging, isOver, activeIndex, index } = useSortable({ id: itemKey });
  function moveWithKeyboard(event: KeyboardEvent) {
    if (event.defaultPrevented || !event.altKey || !['ArrowUp', 'ArrowDown'].includes(event.key)) return;
    if (event.target instanceof Element && event.target.closest('[role="menu"],dialog[open]')) return;
    event.preventDefault();
    onMove(itemKey, event.key === 'ArrowUp' ? -1 : 1);
  }
  return <Tag ref={setNodeRef} className={className} aria-label={Tag === 'article' ? label : undefined}
    data-dragging={isDragging || undefined} data-drop={isOver && !isDragging ? (activeIndex < index ? 'below' : 'above') : undefined} style={{ transform: CSS.Translate.toString(transform), transition }} onKeyDown={moveWithKeyboard}>
    {children(<button type="button" className="ds-button ds-button--text ds-button--icon lr-drag" ref={setActivatorNodeRef}
      {...attributes} {...listeners} aria-roledescription={undefined} aria-label={dragLabel ?? label} aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown">⠿</button>)}
  </Tag>;
}
