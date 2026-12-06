import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { COUNTER_KINDS, GALLERY_LAYOUTS, MAX_COUNTERS, MAX_GALLERY_ITEMS, MAX_PINNED_STEPS, type LongreadBeforeAfter, type LongreadCounters, type LongreadGallery, type LongreadStepsImage } from '@lms/shared/longread-visual';
import { UploadPicker } from '../longread-files/FileEditors.js';
import { RichTextField } from '../../shared/RichTextField.js';
import { btn, Image, Row, text, type Props } from '../longread-visual/editorParts.js';
import { moved, newId, parseVisualBlock } from '../longread-visual/model.js';
import { VisualBlock } from '../longread-visual/VisualBlocks.js';

/** The alternative text of a picture, with the «decorative» mark that replaces it. */
function AltFields({ id, alt, decorative, onAlt, onDecorative }: { id: string; alt: string; decorative?: boolean; onAlt: (value: string) => void; onDecorative?: (value: boolean) => void }) {
  const { t } = useTranslation();
  return <>
    {text(t('longreadFiles.alt'), `${id}-alt`, alt, 2000, onAlt)}
    <small>{t('longreadBlockSettings.altHint')}</small>
    {onDecorative && <label><input type="checkbox" checked={decorative === true} onChange={(event) => onDecorative(event.target.checked)} /> {t('longreadBlockSettings.decorative')}</label>}
  </>;
}

export function GalleryEditor({ lessonId, content, onChange }: Props) {
  const { t } = useTranslation(), id = useId();
  const value = parseVisualBlock('gallery', content) ?? (content as unknown as LongreadGallery);
  const set = (patch: Partial<LongreadGallery>) => onChange({ ...content, ...patch });
  const update = (itemId: string, patch: Partial<LongreadGallery['items'][number]>) => set({ items: value.items.map((item) => item.id === itemId ? { ...item, ...patch } : item) });
  return <div>
    <label htmlFor={`${id}-layout`}>{t('longreadShowcase.layout')}</label>
    <select id={`${id}-layout`} value={value.layout} onChange={(event) => set({ layout: event.target.value as LongreadGallery['layout'] })}>
      {GALLERY_LAYOUTS.map((layout) => <option key={layout} value={layout}>{t(`longreadShowcase.layouts.${layout}`)}</option>)}
    </select>
    {value.layout === 'grid' && <><label htmlFor={`${id}-cols`}>{t('longreadShowcase.perRow')}</label>
      <input id={`${id}-cols`} type="number" min={2} max={4} value={value.perRow} onChange={(event) => set({ perRow: Math.min(4, Math.max(2, Math.round(Number(event.target.value) || 3))) })} /></>}
    {value.items.map((item, index) => <Row key={item.id} index={index} total={value.items.length} removeDisabled={value.items.length <= 1} onMove={(delta) => set({ items: moved(value.items, index, delta) })} onRemove={() => set({ items: value.items.filter((entry) => entry.id !== item.id) })}>
      <Image lessonId={lessonId} fileId={item.fileId} onPick={(fileId) => update(item.id, { fileId })} onRemove={() => update(item.id, { fileId: null })} />
      <AltFields id={`${id}-${item.id}`} alt={item.alt} decorative={item.decorative} onAlt={(alt) => update(item.id, { alt })} onDecorative={(decorative) => update(item.id, { decorative })} />
      {text(t('longreadFiles.caption'), `${id}-c${item.id}`, item.caption, 300, (caption) => update(item.id, { caption }))}
    </Row>)}
    {value.items.length < MAX_GALLERY_ITEMS && <UploadPicker lessonId={lessonId} image multiple label={t('longreadShowcase.addPictures')} onCreated={(files) => set({ items: [...value.items, ...files.slice(0, MAX_GALLERY_ITEMS - value.items.length).map((file) => ({ id: newId(), fileId: file.id, alt: '', decorative: false, caption: '' }))] })} />}
    <button type="button" className={btn} disabled={value.items.length >= MAX_GALLERY_ITEMS} onClick={() => set({ items: [...value.items, { id: newId(), fileId: null, alt: '', decorative: false, caption: '' }] })}>{t('longreadShowcase.addPicture')}</button>
    <VisualBlock type="gallery" content={content} />
  </div>;
}

export function BeforeAfterEditor({ lessonId, content, onChange }: Props) {
  const { t } = useTranslation(), id = useId();
  const value = parseVisualBlock('beforeafter', content) ?? (content as unknown as LongreadBeforeAfter);
  const set = (patch: Partial<LongreadBeforeAfter>) => onChange({ ...content, ...patch });
  const side = (key: 'before' | 'after') => <fieldset className="admin-card" style={{ minWidth: 0, marginBlock: 12, padding: 12 }}>
    <legend>{t(`longreadShowcase.${key}Picture`)}</legend>
    <Image lessonId={lessonId} fileId={value[key].fileId} onPick={(fileId) => set({ [key]: { ...value[key], fileId } })} onRemove={() => set({ [key]: { ...value[key], fileId: null } })} />
    <AltFields id={`${id}-${key}`} alt={value[key].alt} onAlt={(alt) => set({ [key]: { ...value[key], alt } })} />
    {text(t('longreadShowcase.sideLabel'), `${id}-${key}-label`, value[key].label, 40, (label) => set({ [key]: { ...value[key], label } }))}
  </fieldset>;
  return <div>
    {side('before')}{side('after')}
    <RichTextField id={`${id}-caption`} label={t('longreadFiles.caption')} value={value.caption} maxLength={2000} onChange={(caption) => set({ caption })} />
    <label htmlFor={`${id}-start`}>{t('longreadShowcase.start', { value: value.start })}</label>
    <input id={`${id}-start`} type="range" min={0} max={100} value={value.start} onChange={(event) => set({ start: Number(event.target.value) })} />
    <VisualBlock type="beforeafter" content={content} />
  </div>;
}

export function CountersEditor({ content, onChange }: Props) {
  const { t } = useTranslation(), id = useId();
  const value = parseVisualBlock('counters', content) ?? (content as unknown as LongreadCounters);
  const set = (patch: Partial<LongreadCounters>) => onChange({ ...content, ...patch });
  const update = (itemId: string, patch: Partial<LongreadCounters['items'][number]>) => set({ items: value.items.map((item) => item.id === itemId ? { ...item, ...patch } : item) });
  const number = (label: string, key: string, current: number, onValue: (value: number) => void, min?: number) => <><label htmlFor={key}>{label}</label><input id={key} type="number" step="any" min={min} value={current} onChange={(event) => { const parsed = Number(event.target.value); if (Number.isFinite(parsed)) onValue(parsed); }} /></>;
  return <div>
    {value.items.map((item, index) => <Row key={item.id} index={index} total={value.items.length} removeDisabled={value.items.length <= 1} onMove={(delta) => set({ items: moved(value.items, index, delta) })} onRemove={() => set({ items: value.items.filter((entry) => entry.id !== item.id) })}>
      {text(t('longreadShowcase.counterLabel'), `${id}-l${item.id}`, item.label, 100, (label) => update(item.id, { label }))}
      <label htmlFor={`${id}-k${item.id}`}>{t('longreadShowcase.counterKind')}</label>
      <select id={`${id}-k${item.id}`} value={item.kind} onChange={(event) => update(item.id, { kind: event.target.value as typeof item.kind })}>
        {COUNTER_KINDS.map((kind) => <option key={kind} value={kind}>{t(`longreadShowcase.kinds.${kind}`)}</option>)}
      </select>
      {number(t('longreadShowcase.value'), `${id}-v${item.id}`, item.value, (next) => update(item.id, { value: next }))}
      {item.kind === 'ring' && number(t('longreadShowcase.whole'), `${id}-m${item.id}`, item.max, (next) => update(item.id, { max: next > 0 ? next : 1 }), 1)}
      <label htmlFor={`${id}-d${item.id}`}>{t('longreadShowcase.decimals')}</label>
      <select id={`${id}-d${item.id}`} value={item.decimals} onChange={(event) => update(item.id, { decimals: Number(event.target.value) })}>{[0, 1, 2].map((count) => <option key={count} value={count}>{count}</option>)}</select>
      {text(t('longreadShowcase.prefix'), `${id}-p${item.id}`, item.prefix, 10, (prefix) => update(item.id, { prefix }))}
      {text(t('longreadShowcase.suffix'), `${id}-s${item.id}`, item.suffix, 10, (suffix) => update(item.id, { suffix }))}
    </Row>)}
    <button type="button" className={btn} disabled={value.items.length >= MAX_COUNTERS} onClick={() => set({ items: [...value.items, { id: newId(), kind: 'number', value: 100, max: 100, decimals: 0, prefix: '', suffix: '', label: t('longreadVisual.new.counterLabel', { number: value.items.length + 1 }) }] })}>{t('longreadShowcase.addCounter')}</button>
    <VisualBlock type="counters" content={content} />
  </div>;
}

export function StepsImageEditor({ lessonId, content, onChange }: Props) {
  const { t } = useTranslation(), id = useId();
  const value = parseVisualBlock('stepsimage', content) ?? (content as unknown as LongreadStepsImage);
  const set = (patch: Partial<LongreadStepsImage>) => onChange({ ...content, ...patch });
  const update = (stepId: string, patch: Partial<LongreadStepsImage['steps'][number]>) => set({ steps: value.steps.map((step) => step.id === stepId ? { ...step, ...patch } : step) });
  return <div>
    <label htmlFor={`${id}-side`}>{t('longreadShowcase.side')}</label>
    <select id={`${id}-side`} value={value.side} onChange={(event) => set({ side: event.target.value as LongreadStepsImage['side'] })}>
      {(['start', 'end'] as const).map((side) => <option key={side} value={side}>{t(`longreadShowcase.sides.${side}`)}</option>)}
    </select>
    <p>{t('longreadShowcase.stepsHint')}</p>
    {value.steps.map((step, index) => <Row key={step.id} index={index} total={value.steps.length} removeDisabled={value.steps.length <= 1} onMove={(delta) => set({ steps: moved(value.steps, index, delta) })} onRemove={() => set({ steps: value.steps.filter((entry) => entry.id !== step.id) })}>
      {text(t('longreadShowcase.stepTitle'), `${id}-t${step.id}`, step.title, 150, (title) => update(step.id, { title }))}
      <RichTextField id={`${id}-x${step.id}`} label={t('longreadShowcase.stepText')} value={step.text} maxLength={1000} onChange={(next) => update(step.id, { text: next })} />
      <Image lessonId={lessonId} fileId={step.fileId} onPick={(fileId) => update(step.id, { fileId })} onRemove={() => update(step.id, { fileId: null, alt: '', decorative: false })} />
      {step.fileId && <AltFields id={`${id}-${step.id}`} alt={step.alt} decorative={step.decorative} onAlt={(alt) => update(step.id, { alt })} onDecorative={(decorative) => update(step.id, { decorative })} />}
    </Row>)}
    <button type="button" className={btn} disabled={value.steps.length >= MAX_PINNED_STEPS} onClick={() => set({ steps: [...value.steps, { id: newId(), title: t('longreadVisual.new.stepTitle', { number: value.steps.length + 1 }), text: '', fileId: null, alt: '', decorative: false }] })}>{t('longreadShowcase.addStep')}</button>
    <VisualBlock type="stepsimage" content={content} />
  </div>;
}
