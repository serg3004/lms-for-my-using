import { createContext, useContext, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { MARK_COLORS, MAX_MARK_NOTE_LENGTH, type LongreadMark } from '@lms/shared/longread-progress';
import type { ReaderChapter } from '../../shared/api/longreads.js';
import { notesDocument, type MarksState } from './marks.js';
import { documentBlocks, excerpt, MAX_HITS, MIN_QUERY, searchLongread, type TextBlock } from './search.js';
export { GlossaryProvider } from '../../shared/terms.js';

/** PR 593: set by the reader (never by the preview); a block shows its mark buttons only when it is there. */
export const ReaderMarksContext = createContext<MarksState | null>(null);
const NOT_MARKABLE = new Set(['section', 'columns', 'tabs', 'accordion', 'continue', 'exercise', 'divider', 'reaction']);
export const isMarkable = (type: string) => !NOT_MARKABLE.has(type);
const button = { minHeight: 44, minWidth: 44 } as const;

/** One block of the text with the reader's own buttons: bookmark, highlight colour and a private note. The colour is not the only sign: a bar and a label say it too. */
export function MarkableBlock({ blockId, children }: { blockId: string; children: ReactNode }) {
  const state = useContext(ReaderMarksContext);
  const { t } = useTranslation(), id = useId();
  const [open, setOpen] = useState(false), [draft, setDraft] = useState('');
  if (!state) return <>{children}</>;
  const mark = state.marks.get(blockId);
  const toggle = () => { setDraft(mark?.note ?? ''); setOpen((value) => !value); };
  return <div className="lr-mark" data-lr-block={blockId} data-mark-color={mark?.color ?? undefined} data-marked={mark ? '' : undefined} onKeyDown={(event) => { if (event.key === 'Escape' && open) { event.stopPropagation(); setOpen(false); } }}>
    {children}
    <div className="lr-mark-bar lr-no-print">
      <button type="button" className="lr-mark-btn" style={button} aria-pressed={mark?.bookmarked ?? false} aria-label={t(mark?.bookmarked ? 'longreadMarks.unbookmark' : 'longreadMarks.bookmark')} title={t(mark?.bookmarked ? 'longreadMarks.unbookmark' : 'longreadMarks.bookmark')} onClick={() => void state.save(blockId, { bookmarked: !mark?.bookmarked })}><span aria-hidden="true">{mark?.bookmarked ? '★' : '☆'}</span></button>
      <button type="button" className="lr-mark-btn" style={button} aria-expanded={open} aria-controls={`${id}-editor`} aria-label={t('longreadMarks.edit')} title={t('longreadMarks.edit')} onClick={toggle}><span aria-hidden="true">✎</span></button>
    </div>
    {mark?.color && <span className="ui-visually-hidden">{t('longreadMarks.highlighted', { color: t(`longreadMarks.colors.${mark.color}`) })}</span>}
    {mark?.note && !open && <p className="lr-mark-note lr-no-print"><strong>{t('longreadMarks.noteLabel')}:</strong> {mark.note}</p>}
    {open && <div className="lr-mark-editor lr-no-print" id={`${id}-editor`} role="group" aria-label={t('longreadMarks.edit')}>
      <div role="group" aria-label={t('longreadMarks.colorLabel')} className="lr-mark-colors">
        {MARK_COLORS.map((color) => <button key={color} type="button" className="lr-mark-swatch" data-color={color} style={button} aria-pressed={mark?.color === color} aria-label={t(`longreadMarks.colors.${color}`)} title={t(`longreadMarks.colors.${color}`)} onClick={() => void state.save(blockId, { color: mark?.color === color ? null : color })} />)}
        <button type="button" className="admin-btn admin-btn--secondary" style={button} disabled={!mark?.color} onClick={() => void state.save(blockId, { color: null })}>{t('longreadMarks.noColor')}</button>
      </div>
      <label htmlFor={`${id}-note`}>{t('longreadMarks.noteField')}</label>
      <textarea id={`${id}-note`} rows={3} value={draft} maxLength={MAX_MARK_NOTE_LENGTH} onChange={(event) => setDraft(event.target.value)} />
      <small>{t('longreadMarks.private')} · {draft.length}/{MAX_MARK_NOTE_LENGTH}</small>
      <div className="lr-mark-actions">
        <button type="button" className="admin-btn admin-btn--primary" style={button} disabled={draft.trim() === (mark?.note ?? '')} onClick={() => void state.save(blockId, { note: draft })}>{t('longreadMarks.saveNote')}</button>
        <button type="button" className="admin-btn admin-btn--secondary" style={button} disabled={!mark?.note} onClick={() => { setDraft(''); void state.save(blockId, { note: null }); }}>{t('longreadMarks.deleteNote')}</button>
        <button type="button" className="admin-btn admin-btn--secondary" style={button} onClick={() => setOpen(false)}>{t('longreadMarks.close')}</button>
      </div>
    </div>}
  </div>;
}

/** Search through the chapters the reader already has: closed chapters and blocks behind a closed «Continue» were never sent, so they cannot be found. */
export function ReaderSearch({ chapters, onGo }: { chapters: ReaderChapter[]; onGo: (chapter: string, blockId: string) => void }) {
  const { t } = useTranslation(), id = useId();
  const [query, setQuery] = useState('');
  const hits = useMemo(() => searchLongread(chapters, query), [chapters, query]);
  const active = query.trim().length >= MIN_QUERY;
  return <div className="lr-search" role="search">
    <label htmlFor={`${id}-q`}>{t('longreadMarks.searchLabel')}</label>
    <input id={`${id}-q`} type="search" value={query} maxLength={100} placeholder={t('longreadMarks.searchPlaceholder')} onChange={(event) => setQuery(event.target.value)} />
    <p className="ui-visually-hidden" aria-live="polite">{active ? t(hits.length ? 'longreadMarks.found' : 'longreadMarks.nothing', { count: hits.length }) : ''}</p>
    {active && !hits.length && <p>{t('longreadMarks.nothing')}</p>}
    {hits.length > 0 && <>
      <p>{t(hits.length >= MAX_HITS ? 'longreadMarks.foundFirst' : 'longreadMarks.found', { count: hits.length })}</p>
      <ul className="lr-search-hits">{hits.map((hit) => <li key={hit.blockId}>
        <button type="button" className="lr-search-hit" onClick={() => onGo(hit.chapter, hit.blockId)}>
          <small>{hit.chapterTitle}</small>
          <span>{hit.before}<mark>{hit.match}</mark>{hit.after}</span>
        </button>
      </li>)}</ul>
    </>}
  </div>;
}

/** «My marks»: every bookmark, note and highlight of this place with a jump to it, and the notes as a file. */
export function ReaderMarksPanel({ chapters, title, state, onGo }: { chapters: ReaderChapter[]; title: string; state: MarksState; onGo: (chapter: string, blockId: string) => void }) {
  const { t } = useTranslation();
  const blocks = useMemo(() => documentBlocks(chapters), [chapters]);
  const known = useMemo(() => new Map(blocks.map((block) => [block.blockId, block])), [blocks]);
  const marks = [...state.marks.values()];
  const shown = blocks.filter((block) => state.marks.has(block.blockId));
  const lost = marks.filter((mark) => !known.has(mark.blockId));
  const link = useRef<HTMLAnchorElement>(null);
  const colorNames = Object.fromEntries(MARK_COLORS.map((color) => [color, t(`longreadMarks.colors.${color}`)]));
  function download() {
    const text = notesDocument(title, blocks, state.marks, { bookmark: t('longreadMarks.bookmark'), color: colorNames });
    const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }));
    const anchor = link.current; if (!anchor) return;
    anchor.href = url; anchor.download = `${t('longreadMarks.fileName')}.md`; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const summary = (mark: LongreadMark) => [mark.bookmarked ? '★' : '', mark.color ? t(`longreadMarks.colors.${mark.color}`) : '', mark.note ? excerpt(mark.note, 60) : ''].filter(Boolean).join(' · ');
  return <section className="lr-marks-panel" aria-label={t('longreadMarks.panelTitle')}>
    <h3>{t('longreadMarks.panelTitle')}</h3>
    {state.failed && <p role="alert">{t('longreadMarks.failed')}</p>}
    {!marks.length && <p>{t('longreadMarks.empty')}</p>}
    {marks.length > 0 && <ul className="lr-search-hits">
      {shown.map((block: TextBlock) => { const mark = state.marks.get(block.blockId)!; return <li key={block.blockId}>
        <button type="button" className="lr-search-hit" onClick={() => onGo(block.chapter, block.blockId)}>
          <small>{block.chapterTitle} · {summary(mark)}</small><span>{excerpt(block.text)}</span>
        </button>
        <button type="button" className="admin-btn admin-btn--secondary" style={button} aria-label={t('longreadMarks.clear', { text: excerpt(block.text, 40) })} onClick={() => void state.remove(block.blockId)}>{t('longreadMarks.clearShort')}</button>
      </li>; })}
      {lost.map((mark) => <li key={mark.blockId}>
        <span className="lr-search-hit"><small>{t('longreadMarks.unavailable')}</small><span>{summary(mark)}</span></span>
        <button type="button" className="admin-btn admin-btn--secondary" style={button} aria-label={t('longreadMarks.clear', { text: summary(mark) })} onClick={() => void state.remove(mark.blockId)}>{t('longreadMarks.clearShort')}</button>
      </li>)}
    </ul>}
    {marks.length > 0 && <button type="button" className="admin-btn admin-btn--secondary" style={button} onClick={download}>{t('longreadMarks.export')}</button>}
    <a ref={link} hidden aria-hidden="true" tabIndex={-1}>{t('longreadMarks.export')}</a>
  </section>;
}
