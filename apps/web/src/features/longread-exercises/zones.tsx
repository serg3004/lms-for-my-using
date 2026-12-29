import type { CSSProperties, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { PublicQuestionDefinition } from '@lms/shared/assessment-question-types';

import { AssessmentPicture } from '../assessment-materials/AssessmentMaterial.js';

/** The zones of a picture, shared by «drag objects onto the picture» and «tap the right place». */
export type Zone = Extract<PublicQuestionDefinition, { type: 'image_drop' }>['zones'][number];

export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
export const round = (value: number) => Math.round(value * 10) / 10;
const defaultPoints = [{ x: 50, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];

export const zoneStyle = (zone: Zone): CSSProperties => ({
  position: 'absolute', left: `${zone.x}%`, top: `${zone.y}%`, width: `${zone.width}%`, height: `${zone.height}%`,
  borderRadius: zone.shape === 'ellipse' ? '50%' : 4, boxSizing: 'border-box',
  // The polygon is cut out of the zone box; the part outside it neither shows nor takes clicks.
  ...(zone.shape === 'polygon' && zone.points ? { clipPath: `polygon(${zone.points.map((point) => `${point.x}% ${point.y}%`).join(', ')})` } : {}),
});

/** A new zone of the usual size around a point of the picture. */
export const zoneAt = (x: number, y: number): Zone => ({ id: crypto.randomUUID(), shape: 'rect', x: round(clamp(x - 10, 0, 80)), y: round(clamp(y - 7.5, 0, 85)), width: 20, height: 15 });

/** The picture with its zones or marks laid over it; they are children so the author and the learner share the geometry. */
export function Stage({ background, children, onPick }: { background: string; children?: ReactNode; onPick?: (x: number, y: number) => void }) {
  return <div style={{ position: 'relative', maxWidth: '100%', width: 640, touchAction: 'manipulation', ...(onPick ? { cursor: 'crosshair' } : {}) }}
    onClick={onPick ? (event) => {
      if (event.target !== event.currentTarget && !(event.target instanceof HTMLImageElement)) return;
      const box = event.currentTarget.getBoundingClientRect();
      if (box.width > 0 && box.height > 0) onPick(((event.clientX - box.left) / box.width) * 100, ((event.clientY - box.top) / box.height) * 100);
    } : undefined}>
    <AssessmentPicture value={background} />
    {children}
  </div>;
}

/** The zones drawn for the author or in a review: numbered, not clickable. */
export function ZoneOutlines({ zones }: { zones: Zone[] }) {
  return <>{zones.map((zone, index) => <span key={zone.id} aria-hidden="true" style={{ ...zoneStyle(zone), border: '2px solid var(--color-primary)', background: 'rgba(37, 99, 235, .18)', pointerEvents: 'none', fontSize: 12, padding: 2 }}>{index + 1}</span>)}</>;
}

/** Shape, place and size of one zone; `children` are the fields that only one kind of question has. */
export function ZoneFields({ zone, index, onChange, onRemove, canRemove, children }: {
  zone: Zone; index: number; onChange: (zone: Zone) => void; onRemove: () => void; canRemove: boolean; children?: ReactNode;
}) {
  const { t } = useTranslation();
  const name = t('longreadExercises.zone', { number: index + 1 });
  const set = (change: Partial<Zone>) => onChange({ ...zone, ...change });
  const number = (key: 'x' | 'y' | 'width' | 'height', label: string) =>
    <label style={{ display: 'block' }}>{label}
      <input type="number" min={0} max={100} step={1} style={{ minHeight: 44, width: 90 }} aria-label={`${name}: ${label}`} value={zone[key]}
        onChange={(event) => set({ [key]: clamp(Number(event.target.value) || 0, 0, 100) })} />
    </label>;
  const pointName = (axis: 'x' | 'y', pointIndex: number) => t(`longreadExercises.point${axis.toUpperCase()}`, { number: pointIndex + 1 });
  return <fieldset style={{ border: '1px solid var(--color-border)', borderRadius: 8, minWidth: 0, margin: '8px 0' }}>
    <legend>{name}</legend>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'end' }}>
      <label>{t('longreadExercises.zoneShape')}
        <select style={{ minHeight: 44 }} value={zone.shape} onChange={(event) => {
          const shape = event.target.value === 'ellipse' ? 'ellipse' : event.target.value === 'polygon' ? 'polygon' : 'rect';
          const next: Zone = { ...zone, shape };
          if (shape === 'polygon') next.points = zone.points ?? defaultPoints; else delete next.points;
          onChange(next);
        }}>
          <option value="rect">{t('longreadExercises.shapeRect')}</option><option value="ellipse">{t('longreadExercises.shapeEllipse')}</option>
          <option value="polygon">{t('longreadExercises.shapePolygon')}</option>
        </select>
      </label>
      {number('x', t('longreadExercises.zoneX'))}
      {number('y', t('longreadExercises.zoneY'))}
      {number('width', t('longreadExercises.zoneWidth'))}
      {number('height', t('longreadExercises.zoneHeight'))}
      {children}
      <button type="button" className="admin-btn admin-btn--secondary" disabled={!canRemove} onClick={onRemove}>{t('longread.delete')}</button>
    </div>
    {zone.shape === 'polygon' && zone.points && <div>
      <p>{t('longreadExercises.polygonHelp')}</p>
      {zone.points.map((corner, pointIndex) => <div key={pointIndex} style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'end' }}>
        {(['x', 'y'] as const).map((axis) => <label key={axis}>{pointName(axis, pointIndex)}
          <input type="number" min={0} max={100} step={1} style={{ minHeight: 44, width: 90 }} value={corner[axis]} aria-label={`${name}: ${pointName(axis, pointIndex)}`}
            onChange={(event) => set({ points: (zone.points ?? []).map((item, n) => n === pointIndex ? { ...item, [axis]: clamp(Number(event.target.value) || 0, 0, 100) } : item) })} />
        </label>)}
        <button type="button" className="admin-btn admin-btn--secondary" disabled={(zone.points?.length ?? 0) <= 3}
          onClick={() => set({ points: (zone.points ?? []).filter((_, n) => n !== pointIndex) })}>{t('longread.delete')}</button>
      </div>)}
      <button type="button" className="admin-btn admin-btn--secondary" disabled={(zone.points?.length ?? 0) >= 12}
        onClick={() => set({ points: [...(zone.points ?? []), { x: 50, y: 50 }] })}>{t('longreadExercises.addPoint')}</button>
    </div>}
  </fieldset>;
}
