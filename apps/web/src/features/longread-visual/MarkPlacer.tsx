import { useRef, type MouseEvent, type PointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { MAX_MARKERS, type LongreadMarkedImage } from '@lms/shared/longread-visual';
import { Picture } from './Picture.js';
import { ICON_GLYPHS, newId, parseVisualBlock, percent } from './model.js';
import './visual.css';

/** The marked picture on the page being built: press an empty place to add a mark, drag a mark to move it.
 *  The "Add mark" button and the number fields in the settings do the same without a pointer. */
export function MarkPlacer({ content, onChange }: { content: Record<string, unknown>; onChange: (content: Record<string, unknown>) => void }) {
  const { t } = useTranslation(), stage = useRef<HTMLDivElement>(null), dragged = useRef<string | null>(null);
  const value = parseVisualBlock('markedimage', content) ?? (content as unknown as LongreadMarkedImage);
  const set = (markers: LongreadMarkedImage['markers']) => onChange({ ...content, markers });
  const at = (event: { clientX: number; clientY: number }) => {
    const box = stage.current!.getBoundingClientRect();
    return { x: percent(((event.clientX - box.left) / (box.width || 1)) * 100), y: percent(((event.clientY - box.top) / (box.height || 1)) * 100) };
  };
  const add = (event: MouseEvent) => {
    if (!value.fileId || value.markers.length >= MAX_MARKERS || (event.target as HTMLElement).closest('button')) return;
    set([...value.markers, { id: newId(), ...at(event), label: t('longreadVisual.newMarker', { number: value.markers.length + 1 }), text: '', color: '#2563EB', icon: 'info' }]);
  };
  const drag = (event: PointerEvent) => {
    if (dragged.current) set(value.markers.map((marker) => marker.id === dragged.current ? { ...marker, ...at(event) } : marker));
  };
  const drop = () => { dragged.current = null; };
  return <div ref={stage} className="lv-stage lv-placer" onClick={add}>
    <Picture fileId={value.fileId} alt={value.alt} className="lv-img" />
    {value.markers.map((marker, index) => <button key={marker.id} type="button" className="lv-dot" style={{ left: `${marker.x}%`, top: `${marker.y}%`, background: marker.color }}
      aria-label={`${index + 1}. ${marker.label}`} title={marker.label} onPointerDown={(event) => { dragged.current = marker.id; event.currentTarget.setPointerCapture?.(event.pointerId); }}
      onPointerMove={drag} onPointerUp={drop} onPointerCancel={drop}><span aria-hidden="true">{ICON_GLYPHS[marker.icon]}</span></button>)}
  </div>;
}
