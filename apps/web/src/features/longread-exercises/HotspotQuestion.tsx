import { useTranslation } from 'react-i18next';
import type { PublicQuestionDefinition, QuestionDefinition, QuestionResponse } from '@lms/shared/assessment-question-types';

import { AssessmentMaterialField } from '../assessment-materials/AssessmentMaterial.js';
import { Stage, ZoneFields, ZoneOutlines, clamp, round, zoneAt, type Zone } from './zones.js';

type Hotspot = Extract<QuestionDefinition, { type: 'hotspot' }>;
type Point = { x: number; y: number };
const MAX_ZONES = 10;

export function HotspotAuthor({ definition: d, onChange }: { definition: Hotspot; onChange: (definition: QuestionDefinition) => void }) {
  const { t } = useTranslation();
  const add = (x = 50, y = 50) => onChange({ ...d, zones: [...d.zones, zoneAt(x, y)] });
  return <>
    <p>{t('longreadExercises.hotspotHelp')}</p>
    <AssessmentMaterialField value={d.background || null} onChange={(material) => onChange({ ...d, background: material ?? '' })} />
    {d.background ? <Stage background={d.background} onPick={d.zones.length < MAX_ZONES ? add : undefined}>
      <ZoneOutlines zones={d.zones} />
    </Stage> : <p role="status">{t('longreadExercises.dropNoImage')}</p>}
    {d.zones.map((zone, index) => <ZoneFields key={zone.id} zone={zone} index={index} canRemove={d.zones.length > 1}
      onChange={(next) => onChange({ ...d, zones: d.zones.map((item) => item.id === zone.id ? next : item) })}
      onRemove={() => onChange({ ...d, zones: d.zones.filter((item) => item.id !== zone.id) })} />)}
    <button type="button" className="admin-btn admin-btn--secondary" disabled={d.zones.length >= MAX_ZONES} onClick={() => add()}>{t('longreadExercises.addZone')}</button>
  </>;
}

function Mark({ point }: { point: Point }) {
  return <span aria-hidden="true" style={{ position: 'absolute', left: `${point.x}%`, top: `${point.y}%`, width: 22, height: 22, margin: -11, boxSizing: 'border-box', borderRadius: '50%',
    border: '3px solid var(--color-primary)', background: 'rgba(255, 255, 255, .65)', boxShadow: '0 0 0 2px #fff', pointerEvents: 'none' }} />;
}

/** The learner taps the picture; the two numbers under it give the same choice without a pointer. */
export function HotspotResponse({ definition, response, onChange }: {
  definition: Extract<PublicQuestionDefinition, { type: 'hotspot' }>; response?: QuestionResponse; onChange: (response: QuestionResponse) => void;
}) {
  const { t } = useTranslation();
  const point = response?.type === 'hotspot' ? response.point : null;
  const place = (x: number, y: number) => onChange({ type: 'hotspot', point: { x: round(clamp(x, 0, 100)), y: round(clamp(y, 0, 100)) } });
  const field = (axis: 'x' | 'y', label: string) => <label>{label}
    <input type="number" min={0} max={100} step={1} style={{ minHeight: 44, width: 90 }} value={point ? point[axis] : ''}
      onChange={(event) => { const value = Number(event.target.value) || 0; place(axis === 'x' ? value : point?.x ?? 50, axis === 'y' ? value : point?.y ?? 50); }} />
  </label>;
  return <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12 }}>
    <p className="learner-quiz__hint">{t('longreadExercises.hotspotPlay')}</p>
    <Stage background={definition.background} onPick={place}>{point && <Mark point={point} />}</Stage>
    <p role="status" className="learner-quiz__hint">{point ? t('longreadExercises.hotspotMarked', { x: Math.round(point.x), y: Math.round(point.y) }) : t('longreadExercises.hotspotNone')}</p>
    <details>
      <summary style={{ minHeight: 44, display: 'flex', alignItems: 'center', cursor: 'pointer' }}>{t('longreadExercises.hotspotByNumbers')}</summary>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
        {field('x', t('longreadExercises.zoneX'))}
        {field('y', t('longreadExercises.zoneY'))}
      </div>
    </details>
  </div>;
}

/** A review: where the employee tapped and, when the right answer is shown, where they had to. */
export function HotspotReview({ background, point, zones }: { background: string; point: Point | null; zones?: Zone[] }) {
  return <Stage background={background}>
    {zones && <ZoneOutlines zones={zones} />}
    {point && <Mark point={point} />}
  </Stage>;
}
