import { useId, useState, type MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { MAX_PANORAMA_POINTS, MAX_PANORAMA_SCENES, type LongreadPanorama } from '@lms/shared/longread-visual';
import { RichTextField } from '../../shared/RichTextField.js';
import { LongreadMediaContext, useLongreadImageUrl } from '../longread-files/Media.js';
import { btn, Image, Row, text, type Props } from '../longread-visual/editorParts.js';
import { moved, newId, parseVisualBlock } from '../longread-visual/model.js';
import { angles, flat } from './panorama.js';
import PanoramaView from './PanoramaView.js';
import './graphics.css';

type Scene = LongreadPanorama['scenes'][number];
type Point = Scene['points'][number];

/** The flat photo of a scene: the chosen point goes where the author clicks. */
function Placer({ scene, chosen, onPlace }: { scene: Scene; chosen: string | null; onPlace: (yaw: number, pitch: number) => void }) {
  const { t } = useTranslation();
  const { url } = useLongreadImageUrl(scene.fileId);
  const click = (event: MouseEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect(); if (!box.width || !box.height || !chosen) return;
    const next = angles((event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height);
    onPlace(next.yaw, next.pitch);
  };
  if (!url) return null;
  return <><p>{t('longreadGraphics.placeHint')}</p><div className="lg-placer" onClick={click}><img src={url} alt="" />{scene.points.map((point, index) => <span key={point.id} aria-hidden="true" data-on={point.id === chosen || undefined} style={flat(point.yaw, point.pitch)}>{index + 1}</span>)}</div></>;
}

function SceneFields({ lessonId, scene, scenes, onChange }: { lessonId: string; scene: Scene; scenes: Scene[]; onChange: (patch: Partial<Scene>) => void }) {
  const { t } = useTranslation(), id = useId();
  const [chosen, setChosen] = useState<string | null>(null);
  const update = (pointId: string, patch: Partial<Point>) => onChange({ points: scene.points.map((point) => point.id === pointId ? { ...point, ...patch } : point) });
  const number = (value: string, limit: number) => Math.min(limit, Math.max(-limit, Number(value) || 0));
  return <>
    {text(t('longreadGraphics.sceneTitle'), `${id}-title`, scene.title, 80, (title) => onChange({ title }))}
    <Image lessonId={lessonId} fileId={scene.fileId} onPick={(fileId) => onChange({ fileId })} onRemove={() => onChange({ fileId: null })} />
    <p>{t('longreadGraphics.photoHint')}</p>
    {text(t('longreadFiles.alt'), `${id}-alt`, scene.alt, 2000, (alt) => onChange({ alt }))}
    <button type="button" className={btn} disabled={scene.points.length >= MAX_PANORAMA_POINTS} onClick={() => { const point = { id: newId(), yaw: 0, pitch: 0, label: t('longreadVisual.newMarker', { number: scene.points.length + 1 }), text: '', target: null }; onChange({ points: [...scene.points, point] }); setChosen(point.id); }}>{t('longreadGraphics.addPoint')}</button>
    {scene.fileId && <LongreadMediaContext.Provider value={{ lessonId, version: null }}><Placer scene={scene} chosen={chosen} onPlace={(yaw, pitch) => chosen && update(chosen, { yaw, pitch })} /></LongreadMediaContext.Provider>}
    {scene.points.map((point, index) => <Row key={point.id} index={index} total={scene.points.length} onMove={(delta) => onChange({ points: moved(scene.points, index, delta) })} onRemove={() => onChange({ points: scene.points.filter((item) => item.id !== point.id) })}>
      <button type="button" className={btn} aria-pressed={chosen === point.id} onClick={() => setChosen(chosen === point.id ? null : point.id)}>{t('longreadVisual.selectMarker')}</button>
      {text(t('longreadVisual.markerLabel'), `${id}-l${point.id}`, point.label, 60, (label) => update(point.id, { label }))}
      {text(t('longreadGraphics.text'), `${id}-x${point.id}`, point.text, 600, (next) => update(point.id, { text: next }))}
      <label htmlFor={`${id}-to${point.id}`}>{t('longreadGraphics.leadsTo')}</label>
      <select id={`${id}-to${point.id}`} value={point.target ?? ''} onChange={(event) => update(point.id, { target: event.target.value || null })}>
        <option value="">{t('longreadGraphics.nowhere')}</option>
        {scenes.filter((item) => item.id !== scene.id).map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
      </select>
      <label htmlFor={`${id}-y${point.id}`}>{t('longreadGraphics.yaw')}</label><input id={`${id}-y${point.id}`} type="number" min={-180} max={180} value={point.yaw} onChange={(event) => update(point.id, { yaw: number(event.target.value, 180) })} />
      <label htmlFor={`${id}-p${point.id}`}>{t('longreadGraphics.pitch')}</label><input id={`${id}-p${point.id}`} type="number" min={-85} max={85} value={point.pitch} onChange={(event) => update(point.id, { pitch: number(event.target.value, 85) })} />
    </Row>)}
  </>;
}

export function PanoramaEditor({ lessonId, content, onChange }: Props) {
  const { t } = useTranslation(), id = useId();
  const value = parseVisualBlock('panorama', content) ?? (content as unknown as LongreadPanorama);
  const set = (scenes: Scene[]) => onChange({ ...content, scenes });
  // A removed scene takes the ways that led to it with it, so the block stays valid.
  const remove = (sceneId: string) => set(value.scenes.filter((scene) => scene.id !== sceneId).map((scene) => ({ ...scene, points: scene.points.map((point) => point.target === sceneId ? { ...point, target: null } : point) })));
  return <div>
    {value.scenes.map((scene, index) => <Row key={scene.id} index={index} total={value.scenes.length} removeDisabled={value.scenes.length <= 1} onMove={(delta) => set(moved(value.scenes, index, delta))} onRemove={() => remove(scene.id)}>
      <SceneFields lessonId={lessonId} scene={scene} scenes={value.scenes} onChange={(patch) => set(value.scenes.map((item) => item.id === scene.id ? { ...item, ...patch } : item))} />
    </Row>)}
    <button type="button" className={btn} disabled={value.scenes.length >= MAX_PANORAMA_SCENES} onClick={() => set([...value.scenes, { id: newId(), title: t('longreadVisual.new.sceneTitle', { number: value.scenes.length + 1 }), fileId: null, alt: '', points: [] }])}>{t('longreadGraphics.addScene')}</button>
    <RichTextField id={`${id}-caption`} label={t('longreadFiles.caption')} value={value.caption} maxLength={2000} onChange={(caption) => onChange({ ...content, caption })} />
    <LongreadMediaContext.Provider value={{ lessonId, version: null }}>{parseVisualBlock('panorama', content) && <PanoramaView content={value} />}</LongreadMediaContext.Provider>
  </div>;
}
