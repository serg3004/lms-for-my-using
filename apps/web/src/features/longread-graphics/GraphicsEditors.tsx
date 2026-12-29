import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { ARTWORK_IDS, CHART_KINDS, DIAGRAM_KINDS, MAX_CHART_ITEMS, MAX_DIAGRAM_ITEMS, MAX_ICON_CARDS, MAX_PIE_ITEMS, type LongreadArtwork, type LongreadChart, type LongreadDiagram, type LongreadIconCards } from '@lms/shared/longread-visual';
import { btn, Row, text, type Props } from '../longread-visual/editorParts.js';
import { moved, newId, parseVisualBlock } from '../longread-visual/model.js';
import { ArtworkView, ChartView, DiagramView, IconCardsView } from './GraphicsViews.js';
import { IconPicker } from './IconPicker.js';
import { RichTextField } from '../../shared/RichTextField.js';
import { Artwork } from './Artwork.js';
import './graphics.css';

/** The rows of a list block: change one, move it, remove it, add the next. */
function useRows<T extends { id: string }>(items: T[], set: (items: T[]) => void) {
  return {
    update: (id: string, patch: Partial<T>) => set(items.map((item) => item.id === id ? { ...item, ...patch } : item)),
    move: (index: number, delta: number) => set(moved(items, index, delta)),
    remove: (id: string) => set(items.filter((item) => item.id !== id)),
    add: (item: Omit<T, 'id'>) => set([...items, { ...item, id: newId() } as T]),
  };
}

export function ChartEditor({ content, onChange }: Props) {
  const { t } = useTranslation(), id = useId();
  const value = parseVisualBlock('chart', content) ?? (content as unknown as LongreadChart);
  const rows = useRows(value.items, (items) => onChange({ ...content, items }));
  const set = (patch: Partial<LongreadChart>) => onChange({ ...content, ...patch });
  return <div>
    <label htmlFor={`${id}-kind`}>{t('longreadGraphics.kind')}</label>
    <select id={`${id}-kind`} value={value.kind} onChange={(event) => set({ kind: event.target.value as LongreadChart['kind'] })}>
      {CHART_KINDS.map((kind) => <option key={kind} value={kind} disabled={kind === 'line' ? value.items.length < 2 : kind === 'pie' && value.items.length > MAX_PIE_ITEMS}>{t(`longreadGraphics.charts.${kind}`)}</option>)}
    </select>
    {text(t('longreadGraphics.title'), `${id}-title`, value.title, 150, (title) => set({ title }))}
    {text(t('longreadGraphics.unit'), `${id}-unit`, value.unit, 20, (unit) => set({ unit }))}
    {value.items.map((item, index) => <Row key={item.id} index={index} total={value.items.length} removeDisabled={value.items.length <= (value.kind === 'line' ? 2 : 1)} onMove={(delta) => rows.move(index, delta)} onRemove={() => rows.remove(item.id)}>
      {text(t('longreadGraphics.label'), `${id}-l${item.id}`, item.label, 60, (label) => rows.update(item.id, { label }))}
      <label htmlFor={`${id}-v${item.id}`}>{t('longreadGraphics.value')}</label>
      <input id={`${id}-v${item.id}`} type="number" min={0} step="any" value={item.value} onChange={(event) => rows.update(item.id, { value: Math.min(1_000_000_000, Math.max(0, Number(event.target.value) || 0)) })} />
    </Row>)}
    <button type="button" className={btn} disabled={value.items.length >= (value.kind === 'pie' ? MAX_PIE_ITEMS : MAX_CHART_ITEMS)} onClick={() => rows.add({ label: t('longreadVisual.new.chartLabel', { number: value.items.length + 1 }), value: 10 })}>{t('longreadGraphics.addNumber')}</button>
    {parseVisualBlock('chart', content) && <ChartView content={value} />}
  </div>;
}

export function DiagramEditor({ content, onChange }: Props) {
  const { t } = useTranslation(), id = useId();
  const value = parseVisualBlock('diagram', content) ?? (content as unknown as LongreadDiagram);
  const rows = useRows(value.items, (items) => onChange({ ...content, items }));
  return <div>
    <label htmlFor={`${id}-kind`}>{t('longreadGraphics.kind')}</label>
    <select id={`${id}-kind`} value={value.kind} onChange={(event) => onChange({ ...content, kind: event.target.value })}>
      {DIAGRAM_KINDS.map((kind) => <option key={kind} value={kind}>{t(`longreadGraphics.diagrams.${kind}`)}</option>)}
    </select>
    {value.items.map((item, index) => <Row key={item.id} index={index} total={value.items.length} removeDisabled={value.items.length <= 2} onMove={(delta) => rows.move(index, delta)} onRemove={() => rows.remove(item.id)}>
      {text(t('longreadGraphics.title'), `${id}-t${item.id}`, item.title, 80, (title) => rows.update(item.id, { title }))}
      {text(t('longreadGraphics.text'), `${id}-x${item.id}`, item.text, 300, (next) => rows.update(item.id, { text: next }))}
    </Row>)}
    <button type="button" className={btn} disabled={value.items.length >= MAX_DIAGRAM_ITEMS} onClick={() => rows.add({ title: t('longreadVisual.new.stepTitle', { number: value.items.length + 1 }), text: '' })}>{t('longreadGraphics.addStep')}</button>
    {parseVisualBlock('diagram', content) && <DiagramView content={value} />}
  </div>;
}

export function IconCardsEditor({ content, onChange }: Props) {
  const { t } = useTranslation(), id = useId();
  const value = parseVisualBlock('iconcards', content) ?? (content as unknown as LongreadIconCards);
  const rows = useRows(value.items, (items) => onChange({ ...content, items }));
  return <div>
    <label htmlFor={`${id}-row`}>{t('longreadGraphics.perRow')}</label>
    <select id={`${id}-row`} value={value.perRow} onChange={(event) => onChange({ ...content, perRow: Number(event.target.value) })}>{[2, 3, 4].map((count) => <option key={count} value={count}>{count}</option>)}</select>
    {value.items.map((item, index) => <Row key={item.id} index={index} total={value.items.length} removeDisabled={value.items.length <= 1} onMove={(delta) => rows.move(index, delta)} onRemove={() => rows.remove(item.id)}>
      <IconPicker value={item.icon} onPick={(icon) => rows.update(item.id, { icon })} />
      {text(t('longreadGraphics.title'), `${id}-t${item.id}`, item.title, 100, (title) => rows.update(item.id, { title }))}
      {text(t('longreadGraphics.text'), `${id}-x${item.id}`, item.text, 400, (next) => rows.update(item.id, { text: next }))}
    </Row>)}
    <button type="button" className={btn} disabled={value.items.length >= MAX_ICON_CARDS} onClick={() => rows.add({ icon: 'star', title: t('longreadVisual.new.cardTitle', { number: value.items.length + 1 }), text: '' })}>{t('longreadGraphics.addCard')}</button>
    {parseVisualBlock('iconcards', content) && <IconCardsView content={value} />}
  </div>;
}

export function ArtworkEditor({ content, onChange }: Props) {
  const { t } = useTranslation(), id = useId();
  const value = parseVisualBlock('artwork', content) ?? (content as unknown as LongreadArtwork);
  const set = (patch: Partial<LongreadArtwork>) => onChange({ ...content, ...patch });
  return <div>
    <ul className="lg-library" aria-label={t('longreadGraphics.library.art')}>{ARTWORK_IDS.map((art) => <li key={art}><button type="button" className={btn} aria-pressed={value.art === art} onClick={() => set({ art })}><Artwork id={art} /><span>{t(`longreadGraphics.art.${art}`)}</span></button></li>)}</ul>
    {text(t('longreadFiles.alt'), `${id}-alt`, value.alt, 2000, (alt) => set({ alt }))}
    <RichTextField id={`${id}-caption`} label={t('longreadFiles.caption')} value={value.caption} maxLength={2000} onChange={(caption) => set({ caption })} />
    <label htmlFor={`${id}-width`}>{t('longreadFiles.width')}</label>
    <input id={`${id}-width`} type="number" min={20} max={100} value={value.width} onChange={(event) => set({ width: Math.min(100, Math.max(20, Math.round(Number(event.target.value) || 100))) })} />
    <label htmlFor={`${id}-align`}>{t('longreadFiles.align')}</label>
    <select id={`${id}-align`} value={value.align} onChange={(event) => set({ align: event.target.value as LongreadArtwork['align'] })}>{(['start', 'center', 'end'] as const).map((item) => <option key={item} value={item}>{t(`longreadFiles.${item}`)}</option>)}</select>
    <ArtworkView content={value} />
  </div>;
}
