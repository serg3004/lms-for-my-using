import { Character } from '../longread-character/Character.js';
import { lazy, Suspense, useId, useState, type ComponentType, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import type { LongreadAnimation, LongreadCharacter, LongreadDialogue, LongreadFlashcards, LongreadImageText, LongreadLinkPreview, LongreadMarkedImage, LongreadPanorama, LongreadTimeline } from '@lms/shared/longread-visual';
import { RichText, plainText } from '../../shared/RichText.js';
import { Picture } from './Picture.js';
import { ReactionView } from '../longread-reactions/ReactionView.js';
import { ScenarioView } from '../longread-scenario/ScenarioView.js';
import { ArtworkView, ChartView, DiagramView, IconCardsView } from '../longread-graphics/GraphicsViews.js';
import { ICON_GLYPHS, parseVisualBlock, type VisualBlockType } from './model.js';
import './visual.css';

/** PR 590: the player and its CSS are a separate chunk; the Lottie library is fetched only for a Lottie animation. */
const ShowcaseView = lazy(() => import('../longread-showcase/ShowcaseView.js'));
const PanoramaView = lazy(() => import('../longread-graphics/PanoramaView.js'));
function Panorama({ content }: { content: LongreadPanorama }) {
  const { t } = useTranslation();
  return <Suspense fallback={<p role="status">{t('longreadFiles.checking')}</p>}><PanoramaView content={content} /></Suspense>;
}
const AnimationView = lazy(() => import('../longread-animation/AnimationView.js'));
export function AnimationPreview({ content }: { content: LongreadAnimation }) {
  const { t } = useTranslation();
  return <Suspense fallback={<p role="status">{t('longreadFiles.checking')}</p>}><AnimationView content={content} /></Suspense>;
}

/** Marked image: round marks on the picture and the same marks as a list, so nothing depends on hovering or on aiming at a small dot. */
export function MarkedImageView({ content }: { content: LongreadMarkedImage }) {
  const { t } = useTranslation(); const [openId, setOpenId] = useState<string | null>(null); const id = useId();
  const open = content.markers.find((marker) => marker.id === openId) ?? null;
  const toggle = (markerId: string) => setOpenId((current) => current === markerId ? null : markerId);
  return <figure className="lv-marked">
    <div className="lv-stage">
      <Picture fileId={content.fileId} alt={content.alt} className="lv-img" />
      {content.markers.map((marker, index) => <button key={marker.id} type="button" className="lv-dot" style={{ left: `${marker.x}%`, top: `${marker.y}%`, background: marker.color }} aria-expanded={openId === marker.id} aria-controls={`${id}-panel`}
        aria-label={`${index + 1}. ${marker.label}`} data-lr-event="marker" onClick={() => toggle(marker.id)}><span aria-hidden="true">{ICON_GLYPHS[marker.icon]}</span></button>)}
    </div>
    {content.markers.length > 0 && <ul className="lv-list" aria-label={t('longreadVisual.markers')}>{content.markers.map((marker, index) => <li key={marker.id}>
      <button type="button" className="admin-btn admin-btn--secondary" aria-pressed={openId === marker.id} data-lr-event="marker" onClick={() => toggle(marker.id)}>
        <span className="lv-chip" aria-hidden="true" style={{ background: marker.color }}>{ICON_GLYPHS[marker.icon]}</span> {index + 1}. {marker.label}
      </button></li>)}</ul>}
    <div id={`${id}-panel`} role="region" aria-live="polite" className="lv-panel" hidden={!open}>
      {open && <><strong>{open.label}</strong>{plainText(open.text) && <RichText value={open.text} />}</>}
    </div>
    {plainText(content.caption) && <figcaption><RichText value={content.caption} /></figcaption>}
  </figure>;
}

const HEIGHTS = { small: 240, medium: 360, large: 480 } as const;
/** Text on a picture; the shading under the text keeps it readable, and the same text is real text for screen readers. */
export function ImageTextView({ content }: { content: LongreadImageText }) {
  const shade = content.shade / 100;
  const veil = content.textColor === 'light' ? `rgba(0,0,0,${shade})` : `rgba(255,255,255,${shade})`;
  const align = { top: 'flex-start', center: 'center', bottom: 'flex-end' }[content.position];
  const style = { minHeight: HEIGHTS[content.height], justifyContent: align, color: content.textColor === 'light' ? '#fff' : '#111827', '--lv-veil': veil } as CSSProperties;
  return <section className="lv-over" style={style}>
    <Picture fileId={content.fileId} alt={content.alt} className="lv-img" />
    <div className="lv-veil" aria-hidden="true" />
    <div className="lv-text">
      {content.title && <h3>{content.title}</h3>}
      {plainText(content.body) && <RichText value={content.body} />}
      {content.items.length > 0 && <ul>{content.items.map((item, index) => <li key={index}>{item}</li>)}</ul>}
    </div>
  </section>;
}

export function TimelineView({ content }: { content: LongreadTimeline }) {
  const { t } = useTranslation();
  return <ol className={`lv-time lv-time--${content.orientation === 'vertical' ? 'v' : 'h'}`} aria-label={t('longread.types.timeline')} tabIndex={content.orientation === 'horizontal' ? 0 : undefined}>
    {content.events.map((event) => <li key={event.id}>
      <b>{event.label}</b>
      <strong>{event.title}</strong>
      {plainText(event.text) && <RichText value={event.text} />}
    </li>)}
  </ol>;
}

/** Flash cards: a real button per card (keyboard, touch), the side is announced through `aria-pressed` and a text label. */
export function FlashcardsView({ content }: { content: LongreadFlashcards }) {
  const { t } = useTranslation(); const [flipped, setFlipped] = useState<Set<string>>(new Set());
  const toggle = (cardId: string) => setFlipped((current) => { const next = new Set(current); if (!next.delete(cardId)) next.add(cardId); return next; });
  return <div className="lv-cards" style={{ '--lv-cols': content.perRow } as CSSProperties}>
    {content.cards.map((card) => { const back = flipped.has(card.id); return <button key={card.id} type="button" className="lv-card" aria-pressed={back} data-lr-event="flipped" onClick={() => toggle(card.id)}>
      <small>{t(back ? 'longreadVisual.back' : 'longreadVisual.front')}</small>
      <span>{back ? card.back : card.front}</span>
      <small aria-hidden="true">{t('longreadVisual.flipHint')}</small>
    </button>; })}
  </div>;
}

export function LinkPreviewView({ content }: { content: LongreadLinkPreview }) {
  const { t } = useTranslation();
  if (!content.url) return <p className="lv-status">{t('longreadVisual.noLink')}</p>;
  const host = (() => { try { return new URL(content.url).hostname; } catch { return ''; } })();
  return <a className="lv-link" href={content.url} target="_blank" rel="noopener noreferrer nofollow">
    {content.imageUrl && <img src={content.imageUrl} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(event) => { event.currentTarget.hidden = true; }} />}
    <span>
      <small>{content.siteName || host}</small>
      <strong>{content.title || host}</strong>
      {content.description && <span>{content.description}</span>}
      <small>{t('longreadVisual.opensNewTab')}</small>
    </span>
  </a>;
}

/** Dialogue: the next line appears by a button (the lines are announced as they appear); all lines are shown at once when step by step is off. */
export function DialogueView({ content, showAll }: { content: LongreadDialogue; showAll?: boolean }) {
  const { t } = useTranslation(); const [shown, setShown] = useState(1);
  const visible = content.stepByStep && !showAll ? content.lines.slice(0, shown) : content.lines;
  return <div className="lv-chat">
    <ol aria-live={content.stepByStep ? 'polite' : undefined}>{visible.map((line) => {
      const character = content.characters.find((item) => item.id === line.characterId);
      const side = content.characters.findIndex((item) => item.id === line.characterId) % 2 === 1;
      return <li key={line.id} className={side ? 'lv-line lv-line--end' : 'lv-line'}>
        <span className="lv-avatar" aria-hidden="true" style={{ background: character?.color }}>{(character?.name ?? '?').slice(0, 1).toUpperCase()}</span>
        <span className="lv-bubble" style={{ borderColor: character?.color }}><strong>{character?.name}</strong><span>{line.text}</span></span>
      </li>;
    })}</ol>
    {content.stepByStep && !showAll && <div className="lv-acts">
      {shown < content.lines.length ? <>
        <button type="button" className="admin-btn admin-btn--secondary" data-lr-event="step" onClick={() => setShown((count) => count + 1)}>{t('longreadVisual.next', { shown, total: content.lines.length })}</button>
        <button type="button" className="admin-btn admin-btn--secondary" data-lr-event="step" onClick={() => setShown(content.lines.length)}>{t('longreadVisual.showAll')}</button>
      </> : <button type="button" className="admin-btn admin-btn--secondary" onClick={() => setShown(1)}>{t('longreadVisual.again')}</button>}
    </div>}
  </div>;
}

function CharacterView({ content }: { content: LongreadCharacter }) {
  return <Character value={content} />;
}

/** The blocks drawn by one view from their checked payload. */
const VIEWS = {
  markedimage: MarkedImageView, imagetext: ImageTextView, timeline: TimelineView, flashcards: FlashcardsView, linkpreview: LinkPreviewView,
  reaction: ReactionView, character: CharacterView, animation: AnimationPreview,
  chart: ChartView, diagram: DiagramView, iconcards: IconCardsView, panorama: Panorama, artwork: ArtworkView, scenario: ScenarioView,
};

/** The reader and the editor preview: one entry for all new block types; null when the payload does not pass the strict rules. */
export function VisualBlock({ type, content, showAll, blockId }: { type: VisualBlockType; content: unknown; showAll?: boolean; blockId?: string }) {
  const { t } = useTranslation();
  if (type === 'gallery' || type === 'beforeafter' || type === 'counters' || type === 'stepsimage') return <Suspense fallback={<p role="status">{t('longreadFiles.checking')}</p>}><ShowcaseView type={type} content={content} /></Suspense>;
  const value = parseVisualBlock(type, content);
  if (!value) return <p role="note">{t('longreadReader.unsupported')}</p>;
  if (type === 'dialogue') return <DialogueView content={value as LongreadDialogue} showAll={showAll} />;
  const View = VIEWS[type] as ComponentType<{ content: unknown; blockId?: string }>;
  return <View content={value} blockId={blockId} />;
}
