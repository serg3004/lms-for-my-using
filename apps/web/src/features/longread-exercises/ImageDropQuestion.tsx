import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { QuestionDefinition, PublicQuestionDefinition, QuestionResponse } from '@lms/shared/assessment-question-types';

import { AssessmentMaterialField, AssessmentPicture } from '../assessment-materials/AssessmentMaterial.js';
import { Stage, ZoneFields, ZoneOutlines, zoneAt, zoneStyle } from './zones.js';

type ImageDrop = Extract<QuestionDefinition, { type: 'image_drop' }>;
type PublicImageDrop = Extract<PublicQuestionDefinition, { type: 'image_drop' }>;
type DropObject = PublicImageDrop['objects'][number];
type Placement = { zoneId: string; objectId: string };

const objectLabel = (object: { text: string }, index: number, t: (key: string) => string) => object.text || `${t('longreadExercises.dropObject')} ${index + 1}`;

export function ImageDropAuthor({ definition: d, onChange: patch }: { definition: ImageDrop; onChange: (definition: QuestionDefinition) => void }) {
  const { t } = useTranslation();
  const addZone = (x = 10, y = 10) => {
    const zone = zoneAt(x, y);
    patch({ ...d, zones: [...d.zones, zone], correctPairs: [...d.correctPairs, { zoneId: zone.id, objectId: d.objects[0]!.id }] });
  };
  return <>
    <p>{t('longreadExercises.dropHelp')}</p>
    <AssessmentMaterialField value={d.background || null} onChange={(material) => patch({ ...d, background: material ?? '' })} />
    {d.background ? <Stage background={d.background} onPick={d.zones.length < 30 ? addZone : undefined}>
      <ZoneOutlines zones={d.zones} />
    </Stage> : <p role="status">{t('longreadExercises.dropNoImage')}</p>}
    {d.objects.map((object, index) => <div key={object.id} style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'end' }}>
      <label style={{ display: 'block', minWidth: 0, flex: '1 1 220px' }}>{t('longreadExercises.dropObject')} {index + 1}
        <input style={{ width: '100%', minHeight: 44 }} maxLength={2000} value={object.text}
          onChange={(event) => patch({ ...d, objects: d.objects.map((item) => item.id === object.id ? { ...item, text: event.target.value } : item) })} />
      </label>
      <div style={{ flex: '1 1 100%', minWidth: 0 }}>
        <AssessmentMaterialField value={object.image ?? null} onChange={(material) => patch({ ...d, objects: d.objects.map((item) => {
          if (item.id !== object.id) return item;
          const next = { ...item };
          if (material) next.image = material; else delete next.image;
          return next;
        }) })} />
      </div>
      <button type="button" className="admin-btn admin-btn--secondary" disabled={d.objects.length <= 1} onClick={() => {
        const rest = d.objects.filter((item) => item.id !== object.id);
        patch({ ...d, objects: rest, correctPairs: d.correctPairs.map((pair) => pair.objectId === object.id ? { ...pair, objectId: rest[0]!.id } : pair) });
      }}>{t('longread.delete')}</button>
    </div>)}
    <button type="button" className="admin-btn admin-btn--secondary" disabled={d.objects.length >= 30}
      onClick={() => patch({ ...d, objects: [...d.objects, { id: crypto.randomUUID(), text: '' }] })}>{t('longreadExercises.addObject')}</button>
    {d.zones.map((zone, index) => <ZoneFields key={zone.id} zone={zone} index={index} canRemove={d.zones.length > 1}
      onChange={(next) => patch({ ...d, zones: d.zones.map((item) => item.id === zone.id ? next : item) })}
      onRemove={() => patch({ ...d, zones: d.zones.filter((item) => item.id !== zone.id), correctPairs: d.correctPairs.filter((pair) => pair.zoneId !== zone.id) })}>
      <label>{t('longreadExercises.zoneCorrect')}
        <select style={{ minHeight: 44, maxWidth: '100%' }} value={d.correctPairs.find((pair) => pair.zoneId === zone.id)?.objectId ?? ''}
          onChange={(event) => patch({ ...d, correctPairs: d.correctPairs.map((pair) => pair.zoneId === zone.id ? { ...pair, objectId: event.target.value } : pair) })}>
          {d.objects.map((object, position) => <option key={object.id} value={object.id}>{objectLabel(object, position, t)}</option>)}
        </select>
      </label>
    </ZoneFields>)}
    <button type="button" className="admin-btn admin-btn--secondary" disabled={d.zones.length >= 30} onClick={() => addZone()}>{t('longreadExercises.addZone')}</button>
  </>;
}

/** Click or drag an object onto a zone; the lists under the picture give the same choice without a pointer or on a phone. */
export function ImageDropResponse({ definition, response, onChange, id }: {
  definition: PublicImageDrop; response?: QuestionResponse; onChange: (response: QuestionResponse) => void; id: string;
}) {
  const { t } = useTranslation();
  const [picked, setPicked] = useState<string | null>(null);
  const placements: Placement[] = response?.type === 'image_drop' ? response.placements : [];
  const objectAt = (zoneId: string): DropObject | undefined => definition.objects.find((object) => object.id === placements.find((placement) => placement.zoneId === zoneId)?.objectId);
  const place = (zoneId: string, objectId: string) =>
    onChange({ type: 'image_drop', placements: [...placements.filter((placement) => placement.zoneId !== zoneId), ...(objectId ? [{ zoneId, objectId }] : [])] });
  return <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12 }}>
    <p className="learner-quiz__hint">{t('longreadExercises.dropPlay')}</p>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
      {definition.objects.map((object, index) => <button key={object.id} type="button" className="admin-btn admin-btn--secondary" style={{ minHeight: 44, maxWidth: '100%', overflowWrap: 'anywhere' }}
        draggable aria-pressed={picked === object.id} aria-label={objectLabel(object, index, t)} onDragStart={(event) => { event.dataTransfer.setData('text/plain', object.id); setPicked(object.id); }}
        onClick={() => setPicked(picked === object.id ? null : object.id)}>
        {object.image && <AssessmentPicture value={object.image} alt="" style={{ display: 'block', maxWidth: 96, maxHeight: 64, height: 'auto', margin: '0 auto' }} />}{object.text}
      </button>)}
    </div>
    <Stage background={definition.background}>
      {definition.zones.map((zone, index) => {
        const placed = objectAt(zone.id);
        return <button key={zone.id} type="button" aria-label={`${t('longreadExercises.zone', { number: index + 1 })}: ${placed ? objectLabel(placed, definition.objects.indexOf(placed), t) : t('longreadExercises.zoneEmpty')}`}
          style={{ ...zoneStyle(zone), border: '2px dashed var(--color-primary)', background: placed ? 'rgba(37, 99, 235, .3)' : 'rgba(37, 99, 235, .12)', cursor: 'pointer', overflow: 'hidden', fontSize: 12, padding: 2, color: 'inherit', minWidth: 24, minHeight: 24 }}
          onClick={() => { if (picked) { place(zone.id, picked); setPicked(null); } else if (placed) place(zone.id, ''); }}
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => { event.preventDefault(); const objectId = event.dataTransfer.getData('text/plain'); if (definition.objects.some((object) => object.id === objectId)) { place(zone.id, objectId); setPicked(null); } }}>
          {placed ? placed.image ? <AssessmentPicture value={placed.image} alt="" style={{ display: 'block', maxWidth: '100%', maxHeight: '100%', margin: 'auto', objectFit: 'contain' }} /> : placed.text : index + 1}
        </button>;
      })}
    </Stage>
    {definition.zones.map((zone, index) => <div key={zone.id}>
      <label htmlFor={`${id}-zone-${index}`}>{t('longreadExercises.zoneChoose', { number: index + 1 })}</label>
      <select id={`${id}-zone-${index}`} style={{ minHeight: 44, width: '100%', maxWidth: '100%' }} value={objectAt(zone.id)?.id ?? ''} onChange={(event) => place(zone.id, event.target.value)}>
        <option value="">{t('longreadExercises.choose')}</option>
        {definition.objects.map((object, position) => <option key={object.id} value={object.id}>{objectLabel(object, position, t)}</option>)}
      </select>
    </div>)}
    <button type="button" className="admin-btn admin-btn--secondary" style={{ justifySelf: 'start' }} disabled={placements.length === 0}
      onClick={() => { setPicked(null); onChange({ type: 'image_drop', placements: [] }); }}>{t('longreadExercises.resetPlacements')}</button>
  </div>;
}
