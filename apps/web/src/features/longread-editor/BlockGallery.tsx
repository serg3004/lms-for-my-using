import { characterContentSchema } from '@lms/shared/longread-visual';
import { Character } from '../longread-character/Character.js';
import { BlockAppearance } from '../longread-theme/BlockAppearance.js';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog, Tabs } from '../../shared/ui.js';
import { TEMPLATE_IDS } from '../longread-theme/templates.js';
import { templateBlocks } from '../longread-theme/templateBlocks.js';
import { LongreadContent } from '../longread-reader/LongreadContent.js';
import { type AddableBlockType, type EditorBlock, newBlock } from './model.js';
import type { TFunction } from 'i18next';
import { SavedBlocksTab } from '../longread-saved/SavedBlocksTab.js';

const groups = {
  text: ['paragraph', 'heading', 'divider', 'code'],
  lists: ['list'],
  callouts: ['quote', 'note'],
  media: ['image', 'character', 'animation', 'gallery', 'beforeafter', 'imagetext', 'markedimage', 'audio', 'video', 'embed', 'attachments', 'linkpreview'],
  layout: ['section', 'columns', 'table'],
  graphics: ['chart', 'diagram', 'iconcards', 'panorama', 'artwork'],
  interactive: ['tabs', 'accordion', 'timeline', 'flashcards', 'counters', 'stepsimage', 'dialogue', 'scenario', 'reaction', 'exercise', 'continue'],
} satisfies Record<string, AddableBlockType[]>;
const recentKey = 'longread-blocks-recent';
const types: string[] = Object.values(groups).flat();

function getRecent(): AddableBlockType[] {
  try {
    const entries: unknown = JSON.parse(localStorage.getItem(recentKey) ?? '[]');
    if (Array.isArray(entries)) return [...new Set(entries.filter((entry): entry is AddableBlockType => types.includes(entry)))].slice(0, 5);
  } catch { /* The gallery also works without persistent storage. */ }
  return [];
}

const mediaIcons: Partial<Record<string, string>> = {
  section: '▤', image: '▧', animation: '◐', gallery: '▦', beforeafter: '◧', counters: '№', stepsimage: '☰', imagetext: '▧', markedimage: '⊕', audio: '♪', video: '▶', embed: '▶', attachments: '↧', linkpreview: '↗', exercise: '?',
};

/** Stroke icons for the gallery tiles (24 x 24, one or two paths each). */
const ICONS: Record<AddableBlockType, string> = {
  paragraph: 'M4 6h16M4 11h16M4 16h10',
  heading: 'M6 5v14M18 5v14M6 12h12',
  divider: 'M4 12h16',
  code: 'M9 7l-5 5 5 5M15 7l5 5-5 5M13 5l-2 14',
  list: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  quote: 'M5 17c0-4 1-7 4-9M13 17c0-4 1-7 4-9M5 17h4v-4M13 17h4v-4',
  note: 'M12 8h.01M11 12h1v5h1M12 3a9 9 0 100 18 9 9 0 000-18z',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.5 9.5h.01',
  character: 'M12 3a4 4 0 100 8 4 4 0 000-8zM5 21c0-4 3-7 7-7s7 3 7 7',
  animation: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 3v18M12 3a9 9 0 010 18',
  gallery: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  beforeafter: 'M4 5h16v14H4zM12 5v14M8 10l-2 2 2 2M16 10l2 2-2 2',
  imagetext: 'M4 5h9v8H4zM15 6h5M15 10h5M4 17h16M4 20h10',
  markedimage: 'M4 5h16v14H4zM12 9v6M9 12h6',
  audio: 'M9 18V6l10-2v12M9 18a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0zM19 16a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0z',
  video: 'M3 6h12v12H3zM15 10l6-3v10l-6-3',
  embed: 'M3 5h18v14H3zM10 9l5 3-5 3z',
  attachments: 'M20 11l-8 8a5 5 0 01-7-7l8-8a3.5 3.5 0 015 5l-8 8a2 2 0 01-3-3l7-7',
  linkpreview: 'M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1',
  section: 'M4 4h16v16H4zM4 9h16',
  columns: 'M4 4h16v16H4zM12 4v16',
  table: 'M4 4h16v16H4zM4 10h16M4 15h16M10 4v16',
  tabs: 'M3 8h6V4h6v4h6v12H3z',
  accordion: 'M4 5h16v4H4zM4 11h16v4H4zM4 17h16v3H4zM17 7l-1.5-1M17 7l1.5-1',
  timeline: 'M12 3v18M12 6h6M12 12H6M12 18h6M12 6h.01M12 12h.01M12 18h.01',
  flashcards: 'M3 7h13v11H3zM8 4h13v11', reaction: 'M4 12a8 8 0 1 0 16 0a8 8 0 1 0-16 0M8.5 14c2 2.5 5 2.5 7 0M9 9.5h.01M15 9.5h.01',
  counters: 'M5 18V10M12 18V5M19 18v-6', chart: 'M4 4v16h16M8 16v-5M12 16V8M16 16v-7',
  diagram: 'M3 9h5v6H3zM16 9h5v6h-5zM8 12h8M13 9l3 3-3 3', iconcards: 'M4 4h7v16H4zM13 4h7v16h-7zM7.5 8h.01M16.5 8h.01', panorama: 'M3 7c6 3 12 3 18 0v10c-6-3-12-3-18 0zM9 12h.01',
  artwork: 'M4 5h16v14H4zM8.5 9.5a1.5 1.5 0 100 .01M4 17l5-5 4 4 3-3 4 4',
  stepsimage: 'M4 6h16M4 12h10M4 18h16M18 10l2 2-2 2',
  dialogue: 'M4 5h12v9H9l-4 3v-3H4zM20 9v8h-1v3l-4-3h-5',
  scenario: 'M12 3v6M12 9L6 15M12 9l6 6M6 15v5M18 15v5M9 3h6',
  exercise: 'M12 17h.01M9.5 9a2.5 2.5 0 115 0c0 1.5-2.5 2-2.5 4M12 3a9 9 0 100 18 9 9 0 000-18z',
  continue: 'M5 12h14M13 6l6 6-6 6',
};

export function PageBlock({ block, t, preview = false }: { block: EditorBlock; t: TFunction; preview?: boolean }) {
  if (block.type === 'continue') {
    return <BlockAppearance settings={block.settings}>
      <span className={`admin-btn admin-btn--${block.content.color === 'danger' || block.content.color === 'secondary' ? block.content.color : 'primary'}`}>{String(block.content.label || t('longreadProgress.continue'))}</span>
    </BlockAppearance>;
  }
  if (preview && block.type === 'character') {
    const character = characterContentSchema.safeParse(block.content);
    return character.success ? <Character value={character.data} preview still /> : null;
  }
  const icon = mediaIcons[block.type];
  if (icon && (preview || block.type === 'exercise')) {
    return <BlockAppearance settings={block.settings}>
      <div className="lr-media-sample"><span aria-hidden="true">{icon}</span>{!preview && (block.title || t(`longread.types.${block.type}`))}</div>
    </BlockAppearance>;
  }
  return <LongreadContent blocks={[{ ...block, hidden: false }]} chapter={`editor-${block.key}`} allowCopy={false} navigate={() => undefined} t={t} />;
}

export function createBlock(type: AddableBlockType, t: TFunction) {
  return newBlock(type, (number) => t('longread.composite.newItem', { number }), (key, number) => t(`longreadVisual.new.${key}`, { number }));
}

/** A search looks through everything; without one the chosen group is shown alone, so it fits without scrolling. */
function shownGroups(only: string, matches: (type: AddableBlockType) => boolean) {
  return Object.entries(groups).filter(([group]) => only === 'all' || group === only)
    .map(([group, entries]) => ({ group, entries: entries.filter(matches) })).filter(({ entries }) => entries.length);
}

function GroupChips({ chosen, onChoose, t }: { chosen: string; onChoose: (group: string) => void; t: TFunction }) {
  return <div className="lr-gallery-chips" role="group" aria-label={t('longreadCanvas.groupsLabel')}>
    {['all', ...Object.keys(groups)].map((group) => <button key={group} type="button" aria-pressed={group === chosen} onClick={() => onChoose(group)}>{t(group === 'all' ? 'longreadCanvas.allGroups' : `longreadCanvas.groups.${group}`)}</button>)}
  </div>;
}

function GalleryCards({ entries, onPick, t }: { entries: AddableBlockType[]; onPick: (type: AddableBlockType) => void; t: TFunction }) {
  return <ul className="lr-gallery-grid">{entries.map((type) => <GalleryCard key={type} type={type} onPick={onPick} t={t} />)}</ul>;
}

function GalleryCard({ type, onPick, t }: { type: AddableBlockType; onPick: (type: AddableBlockType) => void; t: TFunction }) {
  const name = t(`longread.types.${type}`);
  return <li>
    <button type="button" aria-label={name} data-block-type={type} onClick={() => onPick(type)}>
      <span className="lr-gallery-sample" aria-hidden="true">
        {type === 'divider' && <hr />}
        <svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={ICONS[type]} /></svg>
      </span>
      <span className="lr-gallery-name" aria-hidden="true">{name}</span>
      <span className="lr-gallery-hint">{t(`longreadCanvas.hints.${type}`)}</span>
    </button>
  </li>;
}

export function BlockGallery({ open, onClose, onInsert, onInsertTemplate, templateRoom, tab: startTab = 'blocks', longreadId }: { longreadId?: string | null; tab?: 'blocks' | 'templates'; open: boolean; onClose: () => void; onInsert: (block: EditorBlock) => void; onInsertTemplate: (blocks: EditorBlock[]) => void; templateRoom: number }) {
  const { t, i18n } = useTranslation();
  const input = useRef<HTMLInputElement>(null), titleId = useId();
  const [query, setQuery] = useState(''), [recent, setRecent] = useState(getRecent), [tab, setTab] = useState<'blocks' | 'templates' | 'saved'>('blocks'), [only, setOnly] = useState('all');
  // The window opens on the tab it was asked for; inside it the person switches freely.
  useEffect(() => { if (open) setTab(startTab); }, [open, startTab]);
  const matches = (type: AddableBlockType) => t(`longread.types.${type}`).toLocaleLowerCase(i18n.resolvedLanguage).includes(query.trim().toLocaleLowerCase(i18n.resolvedLanguage));
  const visible = shownGroups(query.trim() ? 'all' : only, matches), browsing = tab === 'blocks' && !query.trim();
  function pick(type: AddableBlockType) {
    const next = [type, ...recent.filter((entry) => entry !== type)].slice(0, 5);
    setRecent(next);
    try { localStorage.setItem(recentKey, JSON.stringify(next)); } catch { /* Keep the current session usable. */ }
    onInsert(createBlock(type, t));
    setQuery('');
  }
  return <Dialog open={open} onClose={() => { setQuery(''); onClose(); }} labelledBy={titleId} initialFocusRef={input} className="lr-gallery">
    {open && <>
      <header className="lr-gallery-header">
        <div className="lr-gallery-title"><h2 id={titleId}>{t('longreadCanvas.gallery')}</h2><button className="ds-button ds-button--text ds-button--icon" type="button" aria-label={t('longread.close')} onClick={() => { setQuery(''); onClose(); }}>×</button></div>
        <Tabs label={t('longreadCanvas.galleryTabs')} idPrefix="lr-gallery" value={tab} onChange={(key) => setTab(key as 'blocks' | 'templates' | 'saved')} tabs={[{ key: 'blocks', label: t('longreadCanvas.tabBlocks') }, { key: 'templates', label: t('longreadCanvas.tabTemplates') }, ...(longreadId ? [{ key: 'saved', label: t('longreadSaved.tab') }] : [])]} />
        <input ref={input} hidden={tab !== 'blocks'} type="search" value={query} aria-label={t('longreadCanvas.search')} placeholder={t('longreadCanvas.search')} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => {
          if (event.key === 'Enter' && visible.length === 1 && visible[0]!.entries.length === 1) {
            event.preventDefault();
            pick(visible[0]!.entries[0]!);
          }
        }} />
        {browsing && <GroupChips chosen={only} onChoose={setOnly} t={t} />}
      </header>
      <div role="tabpanel" id="lr-gallery-panel" aria-labelledby={`lr-gallery-tab-${tab}`}>
      {tab === 'templates' && <><p>{t('longreadTheme.templates.help')}</p><ul className="lr-gallery-grid">{TEMPLATE_IDS.map((id) => <li key={id}>
        <button type="button" disabled={templateRoom < 5} aria-label={t(`longreadTheme.templates.names.${id}`)} onClick={() => onInsertTemplate(templateBlocks(id, t))}>
          <span className="lr-gallery-sample" aria-hidden="true"><svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M4 4h16v6H4zM4 14h7v6H4zM14 14h6v6h-6z" /></svg></span>
          <span className="lr-gallery-name" aria-hidden="true">{t(`longreadTheme.templates.names.${id}`)}</span>
        </button>
      </li>)}</ul></>}
      {tab === 'saved' && longreadId && <SavedBlocksTab longreadId={longreadId} room={templateRoom} onInsert={onInsert} />}
      {browsing && only === 'all' && recent.length > 0 && <><h3>{t('longreadCanvas.recent')}</h3><GalleryCards entries={recent} onPick={pick} t={t} /></>}
      {tab === 'blocks' && visible.map(({ group, entries }) => <section key={group}><h3>{t(`longreadCanvas.groups.${group}`)}</h3><GalleryCards entries={entries} onPick={pick} t={t} /></section>)}
      {tab === 'blocks' && !visible.length && <p role="status">{t('longreadCanvas.noMatches')}</p>}
      </div>
    </>}
  </Dialog>;
}
