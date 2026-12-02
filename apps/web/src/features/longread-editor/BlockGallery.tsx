import { characterContentSchema } from '@lms/shared/longread-visual';
import { Character } from '../longread-character/Character.js';
import { BlockAppearance } from '../longread-theme/BlockAppearance.js';
import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog } from '../../shared/ui.js';
import { LongreadContent } from '../longread-reader/LongreadContent.js';
import { type AddableBlockType, type EditorBlock, newBlock } from './model.js';
import type { TFunction } from 'i18next';

const groups = {
  text: ['paragraph', 'heading', 'divider', 'code'],
  lists: ['list'],
  callouts: ['quote', 'note'],
  media: ['image', 'character', 'animation', 'gallery', 'beforeafter', 'imagetext', 'markedimage', 'audio', 'video', 'embed', 'attachments', 'linkpreview'],
  layout: ['section', 'columns', 'table'],
  interactive: ['tabs', 'accordion', 'timeline', 'flashcards', 'counters', 'stepsimage', 'dialogue', 'exercise', 'continue'],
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

function createBlock(type: AddableBlockType, t: TFunction) {
  return newBlock(type, (number) => t('longread.composite.newItem', { number }), (key, number) => t(`longreadVisual.new.${key}`, { number }));
}

function GalleryCards({ entries, onPick, t }: { entries: AddableBlockType[]; onPick: (type: AddableBlockType) => void; t: TFunction }) {
  return <ul className="lr-gallery-grid">{entries.map((type) => <GalleryCard key={type} type={type} onPick={onPick} t={t} />)}</ul>;
}

function GalleryCard({ type, onPick, t }: { type: AddableBlockType; onPick: (type: AddableBlockType) => void; t: TFunction }) {
  const [block] = useState(() => createBlock(type, t));
  const name = t(`longread.types.${type}`);
  const runs = [{ text: type === 'heading' ? name : t('longreadCanvas.sample') }];
  const content = block.type === 'list' ? { ...block.content, items: [1, 2].map((level) => ({ level, runs })) }
    : 'runs' in block.content ? { ...block.content, runs }
    : block.type === 'code' ? { ...block.content, code: 'const ready = true;' } : block.content;
  return <li>
    <button type="button" aria-label={name} data-block-type={type} onClick={() => onPick(type)}>{name}</button>
    <div className="lr-gallery-sample" inert aria-hidden="true"><PageBlock block={{ ...block, content }} t={t} preview /></div>
  </li>;
}

export function BlockGallery({ open, onClose, onInsert }: { open: boolean; onClose: () => void; onInsert: (block: EditorBlock) => void }) {
  const { t, i18n } = useTranslation();
  const input = useRef<HTMLInputElement>(null), titleId = useId();
  const [query, setQuery] = useState(''), [recent, setRecent] = useState(getRecent);
  const matches = (type: AddableBlockType) => t(`longread.types.${type}`).toLocaleLowerCase(i18n.resolvedLanguage).includes(query.trim().toLocaleLowerCase(i18n.resolvedLanguage));
  const visible = Object.entries(groups).map(([group, entries]) => ({ group, entries: entries.filter(matches) })).filter(({ entries }) => entries.length);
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
        <input ref={input} type="search" value={query} aria-label={t('longreadCanvas.search')} placeholder={t('longreadCanvas.search')} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => {
          if (event.key === 'Enter' && visible.length === 1 && visible[0]!.entries.length === 1) {
            event.preventDefault();
            pick(visible[0]!.entries[0]!);
          }
        }} />
      </header>
      {!query.trim() && recent.length > 0 && <><h3>{t('longreadCanvas.recent')}</h3><GalleryCards entries={recent} onPick={pick} t={t} /></>}
      {visible.map(({ group, entries }) => <section key={group}><h3>{t(`longreadCanvas.groups.${group}`)}</h3><GalleryCards entries={entries} onPick={pick} t={t} /></section>)}
      {!visible.length && <p role="status">{t('longreadCanvas.noMatches')}</p>}
    </>}
  </Dialog>;
}
