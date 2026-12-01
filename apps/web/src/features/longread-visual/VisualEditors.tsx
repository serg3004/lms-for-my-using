import { useId, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ANIMATION_KINDS, ANIMATION_LOOPS, MARKER_ICONS, MAX_LOOP_VIDEO_SECONDS, type LongreadAnimation, MAX_DIALOGUE_CHARACTERS, MAX_DIALOGUE_LINES, MAX_FLASHCARDS, MAX_MARKERS, MAX_TIMELINE_EVENTS, type LongreadDialogue, type LongreadFlashcards, type LongreadImageText, type LongreadLinkPreview, type LongreadMarkedImage, type LongreadTimeline } from '@lms/shared/longread-visual';
import { RichTextField } from '../../shared/RichTextField.js';
import { fetchLongreadLinkPreview } from '../../shared/api/longreads.js';
import { FileStatus, UploadPicker } from '../longread-files/FileEditors.js';
import { LongreadMediaContext } from '../longread-files/Media.js';
import { ICON_GLYPHS, moved, newId, parseVisualBlock, percent, type VisualBlockType } from './model.js';
import { AnimationPreview, DialogueView, FlashcardsView, ImageTextView, LinkPreviewView, MarkedImageView, TimelineView } from './VisualBlocks.js';

type Content = Record<string, unknown>;
type Props = { lessonId: string; target: string; type: VisualBlockType; content: Content; onChange: (content: Content) => void };
const btn = 'admin-btn admin-btn--secondary';

function Row({ index, total, onMove, onRemove, removeDisabled, children }: { index: number; total: number; onMove: (delta: number) => void; onRemove: () => void; removeDisabled?: boolean; children: ReactNode }) {
  const { t } = useTranslation();
  return <fieldset className="admin-card" style={{ minWidth: 0, marginBlock: 12, padding: 12 }}>
    <legend>{index + 1}</legend>
    {children}
    <div className="admin-table-actions" role="group">
      <button type="button" className={btn} disabled={index === 0} onClick={() => onMove(-1)}>{t('longread.up')}</button>
      <button type="button" className={btn} disabled={index === total - 1} onClick={() => onMove(1)}>{t('longread.down')}</button>
      <button type="button" className={btn} disabled={removeDisabled} onClick={onRemove}>{t('longread.delete')}</button>
    </div>
  </fieldset>;
}
const text = (label: string, id: string, value: string, max: number, onChange: (value: string) => void) => <><label htmlFor={id}>{label}</label><input id={id} value={value} maxLength={max} style={{ width: '100%' }} onChange={(event) => onChange(event.target.value)} /></>;

function Image({ lessonId, fileId, onPick, onRemove }: { lessonId: string; fileId: string | null; onPick: (fileId: string) => void; onRemove: () => void }) {
  const { t } = useTranslation();
  return <>
    <UploadPicker lessonId={lessonId} image onCreated={(files) => onPick(files[0]!.id)} />
    {fileId && <><FileStatus lessonId={lessonId} fileId={fileId} /><button type="button" className={btn} onClick={onRemove}>{t('longreadMedia.remove')}</button></>}
  </>;
}

function MarkedImageEditor({ lessonId, content, onChange }: Props) {
  const { t } = useTranslation(), id = useId(), stage = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const value = parseVisualBlock('markedimage', content) ?? (content as unknown as LongreadMarkedImage);
  const set = (patch: Partial<LongreadMarkedImage>) => onChange({ ...content, ...patch });
  const update = (markerId: string, patch: Partial<LongreadMarkedImage['markers'][number]>) => set({ markers: value.markers.map((marker) => marker.id === markerId ? { ...marker, ...patch } : marker) });
  const place = (event: MouseEvent<HTMLDivElement>) => {
    const box = stage.current?.getBoundingClientRect(); if (!box || !box.width || !box.height || !selected || (event.target as HTMLElement).closest('button')) return;
    update(selected, { x: percent(((event.clientX - box.left) / box.width) * 100), y: percent(((event.clientY - box.top) / box.height) * 100) });
  };
  return <div>
    <Image lessonId={lessonId} fileId={value.fileId} onPick={(fileId) => set({ fileId })} onRemove={() => set({ fileId: null })} />
    {text(t('longreadFiles.alt'), `${id}-alt`, value.alt, 2000, (alt) => set({ alt }))}
    <RichTextField id={`${id}-caption`} label={t('longreadFiles.caption')} value={value.caption} maxLength={2000} onChange={(caption) => set({ caption })} />
    <p>{t('longreadVisual.placeHint')}</p>
    <button type="button" className={btn} disabled={value.markers.length >= MAX_MARKERS} onClick={() => { const marker = { id: newId(), x: 50, y: 50, label: t('longreadVisual.newMarker', { number: value.markers.length + 1 }), text: '', color: '#2563EB', icon: 'info' as const }; set({ markers: [...value.markers, marker] }); setSelected(marker.id); }}>{t('longreadVisual.addMarker')}</button>
    {/* Placing a mark by clicking is the quick way; the X/Y fields below do the same without a pointer. */}
    <div ref={stage} onClick={place} style={{ cursor: 'crosshair' }}><MarkedImageView content={value} /></div>
    {value.markers.map((marker, index) => <Row key={marker.id} index={index} total={value.markers.length} onMove={(delta) => set({ markers: moved(value.markers, index, delta) })} onRemove={() => { set({ markers: value.markers.filter((item) => item.id !== marker.id) }); if (selected === marker.id) setSelected(null); }}>
      <div><button type="button" className={btn} aria-pressed={selected === marker.id} onClick={() => setSelected(selected === marker.id ? null : marker.id)}>{t('longreadVisual.selectMarker')}</button></div>
      {text(t('longreadVisual.markerLabel'), `${id}-l${marker.id}`, marker.label, 100, (label) => update(marker.id, { label }))}
      <RichTextField id={`${id}-t${marker.id}`} label={t('longreadVisual.markerText')} value={marker.text} maxLength={1000} onChange={(next) => update(marker.id, { text: next })} />
      <label htmlFor={`${id}-x${marker.id}`}>X, %</label><input id={`${id}-x${marker.id}`} type="number" min={0} max={100} step={0.5} value={marker.x} onChange={(event) => update(marker.id, { x: percent(Number(event.target.value)) })} />
      <label htmlFor={`${id}-y${marker.id}`}>Y, %</label><input id={`${id}-y${marker.id}`} type="number" min={0} max={100} step={0.5} value={marker.y} onChange={(event) => update(marker.id, { y: percent(Number(event.target.value)) })} />
      <label htmlFor={`${id}-c${marker.id}`}>{t('longreadVisual.markerColor')}</label><input id={`${id}-c${marker.id}`} type="color" value={marker.color} onChange={(event) => update(marker.id, { color: event.target.value.toUpperCase() })} />
      <label htmlFor={`${id}-i${marker.id}`}>{t('longreadVisual.markerIcon')}</label>
      <select id={`${id}-i${marker.id}`} value={marker.icon} onChange={(event) => update(marker.id, { icon: event.target.value as typeof marker.icon })}>{MARKER_ICONS.map((icon) => <option key={icon} value={icon}>{ICON_GLYPHS[icon]} {t(`longreadVisual.icons.${icon}`)}</option>)}</select>
    </Row>)}
  </div>;
}

function ImageTextEditor({ lessonId, content, onChange }: Props) {
  const { t } = useTranslation(), id = useId();
  const value = parseVisualBlock('imagetext', content) ?? (content as unknown as LongreadImageText);
  const set = (patch: Partial<LongreadImageText>) => onChange({ ...content, ...patch });
  return <div>
    <Image lessonId={lessonId} fileId={value.fileId} onPick={(fileId) => set({ fileId })} onRemove={() => set({ fileId: null })} />
    {text(t('longreadFiles.alt'), `${id}-alt`, value.alt, 2000, (alt) => set({ alt }))}
    {text(t('longreadVisual.imageTitle'), `${id}-title`, value.title, 200, (title) => set({ title }))}
    <RichTextField id={`${id}-body`} label={t('longreadVisual.imageBody')} value={value.body} maxLength={4000} onChange={(body) => set({ body })} />
    <label htmlFor={`${id}-items`}>{t('longreadVisual.imageItems')}</label>
    <textarea id={`${id}-items`} rows={4} style={{ width: '100%' }} value={value.items.join('\n')} onChange={(event) => set({ items: event.target.value.split('\n').slice(0, 10).map((line) => line.slice(0, 300)) })} />
    <label htmlFor={`${id}-pos`}>{t('longreadVisual.position')}</label>
    <select id={`${id}-pos`} value={value.position} onChange={(event) => set({ position: event.target.value as LongreadImageText['position'] })}>{(['top', 'center', 'bottom'] as const).map((item) => <option key={item} value={item}>{t(`longreadVisual.positions.${item}`)}</option>)}</select>
    <label htmlFor={`${id}-color`}>{t('longreadVisual.textColor')}</label>
    <select id={`${id}-color`} value={value.textColor} onChange={(event) => set({ textColor: event.target.value as LongreadImageText['textColor'] })}>{(['light', 'dark'] as const).map((item) => <option key={item} value={item}>{t(`longreadVisual.textColors.${item}`)}</option>)}</select>
    <label htmlFor={`${id}-shade`}>{t('longreadVisual.shade', { value: value.shade })}</label>
    <input id={`${id}-shade`} type="range" min={0} max={80} step={5} value={value.shade} onChange={(event) => set({ shade: Number(event.target.value) })} />
    <label htmlFor={`${id}-height`}>{t('longreadVisual.height')}</label>
    <select id={`${id}-height`} value={value.height} onChange={(event) => set({ height: event.target.value as LongreadImageText['height'] })}>{(['small', 'medium', 'large'] as const).map((item) => <option key={item} value={item}>{t(`longreadVisual.heights.${item}`)}</option>)}</select>
    <ImageTextView content={value} />
  </div>;
}

function TimelineEditor({ content, onChange }: Props) {
  const { t } = useTranslation(), id = useId();
  const value = parseVisualBlock('timeline', content) ?? (content as unknown as LongreadTimeline);
  const set = (patch: Partial<LongreadTimeline>) => onChange({ ...content, ...patch });
  const update = (eventId: string, patch: Partial<LongreadTimeline['events'][number]>) => set({ events: value.events.map((event) => event.id === eventId ? { ...event, ...patch } : event) });
  return <div>
    <label htmlFor={`${id}-o`}>{t('longreadVisual.orientation')}</label>
    <select id={`${id}-o`} value={value.orientation} onChange={(event) => set({ orientation: event.target.value as LongreadTimeline['orientation'] })}>{(['vertical', 'horizontal'] as const).map((item) => <option key={item} value={item}>{t(`longreadVisual.orientations.${item}`)}</option>)}</select>
    {value.events.map((event, index) => <Row key={event.id} index={index} total={value.events.length} removeDisabled={value.events.length <= 1} onMove={(delta) => set({ events: moved(value.events, index, delta) })} onRemove={() => set({ events: value.events.filter((item) => item.id !== event.id) })}>
      {text(t('longreadVisual.eventLabel'), `${id}-l${event.id}`, event.label, 60, (label) => update(event.id, { label }))}
      {text(t('longreadVisual.eventTitle'), `${id}-t${event.id}`, event.title, 150, (title) => update(event.id, { title }))}
      <RichTextField id={`${id}-x${event.id}`} label={t('longreadVisual.eventText')} value={event.text} maxLength={1000} onChange={(next) => update(event.id, { text: next })} />
    </Row>)}
    <button type="button" className={btn} disabled={value.events.length >= MAX_TIMELINE_EVENTS} onClick={() => set({ events: [...value.events, { id: newId(), label: t('longreadVisual.new.eventLabel', { number: value.events.length + 1 }), title: t('longreadVisual.new.eventTitle', { number: value.events.length + 1 }), text: '' }] })}>{t('longreadVisual.addEvent')}</button>
    <TimelineView content={value} />
  </div>;
}

function FlashcardsEditor({ content, onChange }: Props) {
  const { t } = useTranslation(), id = useId();
  const value = parseVisualBlock('flashcards', content) ?? (content as unknown as LongreadFlashcards);
  const set = (patch: Partial<LongreadFlashcards>) => onChange({ ...content, ...patch });
  const update = (cardId: string, patch: Partial<LongreadFlashcards['cards'][number]>) => set({ cards: value.cards.map((card) => card.id === cardId ? { ...card, ...patch } : card) });
  return <div>
    <label htmlFor={`${id}-n`}>{t('longreadVisual.perRow')}</label>
    <select id={`${id}-n`} value={value.perRow} onChange={(event) => set({ perRow: Number(event.target.value) })}>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}</select>
    {value.cards.map((card, index) => <Row key={card.id} index={index} total={value.cards.length} removeDisabled={value.cards.length <= 1} onMove={(delta) => set({ cards: moved(value.cards, index, delta) })} onRemove={() => set({ cards: value.cards.filter((item) => item.id !== card.id) })}>
      {text(t('longreadVisual.front'), `${id}-f${card.id}`, card.front, 300, (front) => update(card.id, { front }))}
      {text(t('longreadVisual.back'), `${id}-b${card.id}`, card.back, 600, (back) => update(card.id, { back }))}
    </Row>)}
    <button type="button" className={btn} disabled={value.cards.length >= MAX_FLASHCARDS} onClick={() => set({ cards: [...value.cards, { id: newId(), front: t('longreadVisual.new.front', { number: value.cards.length + 1 }), back: t('longreadVisual.new.back', { number: value.cards.length + 1 }) }] })}>{t('longreadVisual.addCard')}</button>
    <FlashcardsView content={value} />
  </div>;
}

function LinkPreviewEditor({ target, content, onChange }: Props) {
  const { t } = useTranslation(), id = useId();
  const value = parseVisualBlock('linkpreview', content) ?? (content as unknown as LongreadLinkPreview);
  const [address, setAddress] = useState(value.url ?? ''), [busy, setBusy] = useState(false), [error, setError] = useState(false);
  const latest = useRef({ content, onChange }); latest.current = { content, onChange };
  const set = (patch: Partial<LongreadLinkPreview>) => onChange({ ...content, ...patch });
  return <div>
    <label htmlFor={`${id}-url`}>{t('longreadVisual.linkAddress')}</label>
    <input id={`${id}-url`} type="url" inputMode="url" maxLength={2048} value={address} style={{ width: '100%' }} onChange={(event) => setAddress(event.target.value)} />
    <p>{t('longreadVisual.linkHelp')}</p>
    <button type="button" className={btn} disabled={busy || !address.trim()} onClick={() => {
      setBusy(true); setError(false);
      void fetchLongreadLinkPreview(target, address.trim()).then((preview) => { latest.current.onChange({ ...latest.current.content, ...preview }); setAddress(preview.url ?? ''); }).catch(() => setError(true)).finally(() => setBusy(false));
    }}>{t(busy ? 'common.saving' : 'longreadVisual.fetchPreview')}</button>
    {error && <p role="alert">{t('longreadVisual.previewFailed')}</p>}
    {value.url && <>
      {text(t('longreadVisual.linkTitle'), `${id}-title`, value.title, 200, (title) => set({ title }))}
      <label htmlFor={`${id}-desc`}>{t('longreadVisual.linkDescription')}</label>
      <textarea id={`${id}-desc`} rows={3} maxLength={500} style={{ width: '100%' }} value={value.description} onChange={(event) => set({ description: event.target.value })} />
      {value.imageUrl && <button type="button" className={btn} onClick={() => set({ imageUrl: null })}>{t('longreadVisual.removeLinkImage')}</button>}
    </>}
    <LinkPreviewView content={value} />
  </div>;
}

function DialogueEditor({ content, onChange }: Props) {
  const { t } = useTranslation(), id = useId();
  const value = parseVisualBlock('dialogue', content) ?? (content as unknown as LongreadDialogue);
  const set = (patch: Partial<LongreadDialogue>) => onChange({ ...content, ...patch });
  const updateCharacter = (characterId: string, patch: Partial<LongreadDialogue['characters'][number]>) => set({ characters: value.characters.map((item) => item.id === characterId ? { ...item, ...patch } : item) });
  const updateLine = (lineId: string, patch: Partial<LongreadDialogue['lines'][number]>) => set({ lines: value.lines.map((item) => item.id === lineId ? { ...item, ...patch } : item) });
  return <div>
    <label style={{ display: 'inline-flex', gap: 8, alignItems: 'center', minHeight: 44 }}><input type="checkbox" style={{ width: 'auto' }} checked={value.stepByStep} onChange={(event) => set({ stepByStep: event.target.checked })} /> {t('longreadVisual.stepByStep')}</label>
    <h4>{t('longreadVisual.characters')}</h4>
    {value.characters.map((character, index) => <Row key={character.id} index={index} total={value.characters.length} removeDisabled={value.characters.length <= 1}
      onMove={(delta) => set({ characters: moved(value.characters, index, delta) })} onRemove={() => set({ characters: value.characters.filter((item) => item.id !== character.id), lines: value.lines.filter((line) => line.characterId !== character.id) })}>
      {text(t('longreadVisual.characterName'), `${id}-n${character.id}`, character.name, 40, (name) => updateCharacter(character.id, { name }))}
      <label htmlFor={`${id}-c${character.id}`}>{t('longreadVisual.markerColor')}</label><input id={`${id}-c${character.id}`} type="color" value={character.color} onChange={(event) => updateCharacter(character.id, { color: event.target.value.toUpperCase() })} />
    </Row>)}
    <button type="button" className={btn} disabled={value.characters.length >= MAX_DIALOGUE_CHARACTERS} onClick={() => set({ characters: [...value.characters, { id: newId(), name: t('longreadVisual.new.character', { number: value.characters.length + 1 }), color: '#047857' }] })}>{t('longreadVisual.addCharacter')}</button>
    <h4>{t('longreadVisual.lines')}</h4>
    {value.lines.map((line, index) => <Row key={line.id} index={index} total={value.lines.length} removeDisabled={value.lines.length <= 1} onMove={(delta) => set({ lines: moved(value.lines, index, delta) })} onRemove={() => set({ lines: value.lines.filter((item) => item.id !== line.id) })}>
      <label htmlFor={`${id}-w${line.id}`}>{t('longreadVisual.speaker')}</label>
      <select id={`${id}-w${line.id}`} value={line.characterId} onChange={(event) => updateLine(line.id, { characterId: event.target.value })}>{value.characters.map((character) => <option key={character.id} value={character.id}>{character.name}</option>)}</select>
      <label htmlFor={`${id}-x${line.id}`}>{t('longreadVisual.lineText')}</label>
      <textarea id={`${id}-x${line.id}`} rows={2} maxLength={600} style={{ width: '100%' }} value={line.text} onChange={(event) => updateLine(line.id, { text: event.target.value })} />
    </Row>)}
    <button type="button" className={btn} disabled={value.lines.length >= MAX_DIALOGUE_LINES} onClick={() => set({ lines: [...value.lines, { id: newId(), characterId: value.characters[value.lines.length % value.characters.length]!.id, text: t('longreadVisual.new.line', { number: value.lines.length + 1 }) }] })}>{t('longreadVisual.addLine')}</button>
    <DialogueView content={value} showAll />
  </div>;
}

/** The length of a video file in seconds, read by the browser before anything is uploaded; null when the browser cannot tell. */
function videoSeconds(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const element = document.createElement('video'), address = URL.createObjectURL(file);
    const done = (value: number | null) => { URL.revokeObjectURL(address); resolve(value); };
    element.preload = 'metadata'; element.onloadedmetadata = () => done(Number.isFinite(element.duration) ? element.duration : null); element.onerror = () => done(null); element.src = address;
  });
}
const animationCategory = { image: 'animatedImage', lottie: 'lottie', video: 'video' } as const;

function AnimationEditor({ lessonId, content, onChange }: Props) {
  const { t } = useTranslation(), id = useId();
  const value = parseVisualBlock('animation', content) ?? (content as unknown as LongreadAnimation);
  const set = (patch: Partial<LongreadAnimation>) => onChange({ ...content, ...patch });
  return <div>
    <label htmlFor={`${id}-kind`}>{t('longreadAnimation.kind')}</label>
    <select id={`${id}-kind`} value={value.kind} onChange={(event) => set({ kind: event.target.value as LongreadAnimation['kind'], fileId: null })}>
      {ANIMATION_KINDS.map((kind) => <option key={kind} value={kind}>{t(`longreadAnimation.kinds.${kind}`)}</option>)}
    </select>
    <UploadPicker lessonId={lessonId} category={animationCategory[value.kind]} label={t('longreadAnimation.upload')} hint={t(`longreadAnimation.formats.${value.kind}`, { seconds: MAX_LOOP_VIDEO_SECONDS })}
      check={value.kind === 'video' ? async (file) => { const seconds = await videoSeconds(file); return seconds !== null && seconds > MAX_LOOP_VIDEO_SECONDS ? t('longreadAnimation.tooLong', { seconds: MAX_LOOP_VIDEO_SECONDS }) : null; } : undefined}
      onCreated={(files) => set({ fileId: files[0]!.id })} />
    {value.fileId && <><FileStatus lessonId={lessonId} fileId={value.fileId} /><button type="button" className={btn} onClick={() => set({ fileId: null })}>{t('longreadMedia.remove')}</button></>}
    {text(t('longreadFiles.alt'), `${id}-alt`, value.alt, 2000, (alt) => set({ alt }))}
    <small>{t('longreadBlockSettings.altHint')}</small>
    <label><input type="checkbox" checked={value.decorative} onChange={(event) => set({ decorative: event.target.checked })} /> {t('longreadBlockSettings.decorative')}</label>
    <RichTextField id={`${id}-caption`} label={t('longreadFiles.caption')} value={value.caption} maxLength={2000} onChange={(caption) => set({ caption })} />
    <label htmlFor={`${id}-width`}>{t('longreadFiles.width')}</label>
    <input id={`${id}-width`} type="number" min={10} max={100} value={value.width} onChange={(event) => set({ width: Math.min(100, Math.max(10, Math.round(Number(event.target.value) || 100))) })} />
    <label htmlFor={`${id}-align`}>{t('longreadFiles.align')}</label>
    <select id={`${id}-align`} value={value.align} onChange={(event) => set({ align: event.target.value as LongreadAnimation['align'] })}>
      {(['start', 'center', 'end'] as const).map((align) => <option key={align} value={align}>{t(`longreadBlockSettings.${align}`)}</option>)}
    </select>
    <label htmlFor={`${id}-loop`}>{t('longreadAnimation.loop')}</label>
    <select id={`${id}-loop`} value={value.loop} disabled={value.kind === 'image'} onChange={(event) => set({ loop: event.target.value as LongreadAnimation['loop'] })}>
      {ANIMATION_LOOPS.map((loop) => <option key={loop} value={loop}>{t(`longreadAnimation.loops.${loop}`)}</option>)}
    </select>
    {value.kind === 'image' && <small>{t('longreadAnimation.imageLoopNote')}</small>}
    <AnimationPreview content={value} />
  </div>;
}

/** The editor of one of the six new blocks. A block whose content does not pass the strict rules is still shown, so the author can correct it. */
export function VisualEditor(props: Props) {
  const editor = { markedimage: MarkedImageEditor, imagetext: ImageTextEditor, timeline: TimelineEditor, flashcards: FlashcardsEditor, linkpreview: LinkPreviewEditor, dialogue: DialogueEditor, animation: AnimationEditor }[props.type];
  const Editor = editor;
  return <LongreadMediaContext.Provider value={{ lessonId: props.lessonId, version: null }}><Editor {...props} /></LongreadMediaContext.Provider>;
}
