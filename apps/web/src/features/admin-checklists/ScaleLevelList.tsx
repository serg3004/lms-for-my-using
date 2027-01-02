import { useState, type ReactNode } from 'react';
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { TFunction } from 'i18next';

import { ColorField } from '../../shared/ColorField.js';
import { Button, Input } from '../../shared/ui.js';
import { SCALE_MIN_LEVELS, moveScaleLevelDraft, type ScaleLevelDraft } from './domain.js';

type ListProps = { levels: ScaleLevelDraft[]; readOnly: boolean; onChange: (levels: ScaleLevelDraft[]) => void; t: TFunction };

function LevelActions({ levelKey, index, levels, onChange, t }: Omit<ListProps, 'readOnly'> & { levelKey: string; index: number }) {
  const n = index + 1;
  return (
    <>
      <Button
        aria-label={t('admin.checklists.scaleManager.moveLevelUp', 'Move level {{n}} up', { n })}
        disabled={index === 0}
        onClick={() => onChange(moveScaleLevelDraft(levels, index, 'up'))}
        type="button"
        variant="secondary"
      >
        ↑
      </Button>
      <Button
        aria-label={t('admin.checklists.scaleManager.moveLevelDown', 'Move level {{n}} down', { n })}
        disabled={index === levels.length - 1}
        onClick={() => onChange(moveScaleLevelDraft(levels, index, 'down'))}
        type="button"
        variant="secondary"
      >
        ↓
      </Button>
      <Button
        aria-label={t('admin.checklists.scaleManager.removeLevel', 'Remove level {{n}}', { n })}
        disabled={levels.length <= SCALE_MIN_LEVELS}
        onClick={() => onChange(levels.filter((l) => l.key !== levelKey))}
        type="button"
        variant="secondary"
      >
        ✕
      </Button>
    </>
  );
}

type LevelProps = ListProps & { level: ScaleLevelDraft; index: number };

/** The fields of one level placed into its row. */
function ScaleLevelFields({ level, index, levels, readOnly, onChange, t }: LevelProps) {
  const n = index + 1;
  const patchLevel = (patch: Partial<ScaleLevelDraft>) => onChange(levels.map((other) => other.key === level.key ? { ...other, ...patch } : other));
  return (
    <ScaleLevelRow dragLabel={t('admin.checklists.scaleManager.dragLevel', 'Drag level {{n}}', { n })} levelKey={level.key} readOnly={readOnly}
      actions={!readOnly && <LevelActions index={index} levelKey={level.key} levels={levels} onChange={onChange} t={t} />}
      name={
        <Input
          aria-label={t('admin.checklists.scaleManager.levelName', 'Level {{n}} name', { n })}
          disabled={readOnly}
          maxLength={80}
          onChange={(e) => patchLevel({ label: e.target.value })}
          placeholder={t('admin.checklists.scaleManager.colName', 'Name')}
          value={level.label}
        />
      }
      points={
        <Input
          aria-label={t('admin.checklists.scaleManager.levelScore', 'Level {{n}} points', { n })}
          disabled={readOnly}
          inputMode="numeric"
          onChange={(e) => patchLevel({ score: e.target.value })}
          placeholder={t('admin.checklists.scaleManager.colScore', 'Points')}
          value={level.score}
        />
      }
      color={
        <ColorField
          disabled={readOnly}
          label={t('admin.checklists.scaleManager.levelColor', 'Level {{n}} colour', { n })}
          onChange={(color) => patchLevel({ color })}
          value={level.color}
        />
      }
    />
  );
}

/** The sortable levels of a scale; a move by dragging is announced to screen readers. */
export function ScaleLevelList({ levels, readOnly, onChange, t }: ListProps) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const [moved, setMoved] = useState('');
  function dropLevel({ active, over }: DragEndEvent) {
    if (readOnly || !over || active.id === over.id) return;
    const from = levels.findIndex((level) => level.key === active.id), to = levels.findIndex((level) => level.key === over.id);
    if (from < 0 || to < 0) return;
    onChange(arrayMove(levels, from, to));
    setMoved(t('admin.checklists.scaleManager.levelMoved', 'Level {{n}} moved to position {{pos}}.', { n: from + 1, pos: to + 1 }));
  }
  return (
    <>
      <DndContext collisionDetection={closestCenter} onDragEnd={dropLevel} sensors={sensors}>
        <SortableContext items={levels.map((level) => level.key)} strategy={verticalListSortingStrategy}>
          <ol className="scale-levels">
            {levels.map((level, index) => (
              <ScaleLevelFields index={index} key={level.key} level={level} levels={levels} onChange={onChange} readOnly={readOnly} t={t} />
            ))}
          </ol>
        </SortableContext>
      </DndContext>
      <p className="ui-visually-hidden" role="status">{moved}</p>
    </>
  );
}

/** PR 579: one level: handle, name, points and buttons in one grid row, the colour under them; the whole row can be dragged by the handle. */
function ScaleLevelRow({ levelKey, dragLabel, readOnly, actions, name, points, color }: { levelKey: string; dragLabel: string; readOnly: boolean; actions: ReactNode; name: ReactNode; points: ReactNode; color: ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: levelKey, disabled: readOnly });
  return (
    <li className={isDragging ? 'scale-level scale-level--dragging' : 'scale-level'} ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }}>
      {readOnly ? <span /> : <button aria-label={dragLabel} className="admin-drag scale-level__handle" ref={setActivatorNodeRef} type="button" {...attributes} {...listeners}>⋮⋮</button>}
      <div className="scale-level__name">{name}</div>
      <div className="scale-level__score">{points}</div>
      <div className="scale-level__actions">{actions}</div>
      <div className="scale-level__color">{color}</div>
    </li>
  );
}
