import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import type { LongreadReaderDocument } from '../../shared/api/longreads.js';
import type { ChapterAccess } from './chapterView.js';
import { chapterHash, type TocEntry } from './model.js';
import { ReaderSearch } from './ReaderTools.js';

type Chapter = LongreadReaderDocument['chapters'][number];
export const control: CSSProperties = { minHeight: 44, maxWidth: '100%' };

type SidebarProps = {
  data: LongreadReaderDocument; chapter: Chapter; access: ChapterAccess; busy: boolean;
  contents: TocEntry[]; hasToc: boolean; tocId: string; tocOpen: boolean; onToggleToc: () => void;
  navigate: (anchor: string, index?: number | null) => Promise<void>;
  onGo: (anchor: string, blockId: string) => void;
};

function Contents({ entries, chapter, busy, navigate }: { entries: TocEntry[]; chapter: Chapter; busy: boolean; navigate: SidebarProps['navigate'] }) {
  const { t } = useTranslation();
  return <ul style={{ paddingInlineStart: 20 }}>{entries.map((entry) => <li key={entry.index}>
    <a href={chapterHash(chapter.anchor, entry.index)} aria-disabled={busy || undefined} style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, overflowWrap: 'anywhere' }} onClick={(event) => { event.preventDefault(); void navigate(chapter.anchor, entry.index); }}>{entry.label || t('longreadReader.untitledHeading')}</a>
    {entry.children.length > 0 && <Contents entries={entry.children} chapter={chapter} busy={busy} navigate={navigate} />}
  </li>)}</ul>;
}

function ChapterButton({ item, current, locked, done, busy, lockedDescriptionId, navigate }: {
  item: Chapter; current: boolean; locked: boolean; done: boolean; busy: boolean; lockedDescriptionId: string; navigate: SidebarProps['navigate'];
}) {
  const { t } = useTranslation();
  const status = locked ? 'locked' : done ? 'completed' : 'available';
  return <li>
    <button className="ds-button ds-button--ghost" type="button" aria-current={current ? 'step' : undefined} aria-describedby={locked ? lockedDescriptionId : undefined} disabled={locked || busy}
      data-status={current && !done ? 'current' : status} onClick={() => !current && void navigate(item.anchor)}>
      <bdi>{item.title}</bdi>
      <small>{current && t('longreadReader.chapterCurrent')}{current && done && ' · '}{(!current || done) && t(`longreadReader.chapterStatus.${status}`)}</small>
    </button>
  </li>;
}

function ProgressBar({ completion, tocId }: { completion: LongreadReaderDocument['completion']; tocId: string }) {
  const { t } = useTranslation();
  if (!completion || completion.requiredCount <= 0) return null;
  return <div aria-live="polite" className="lr-reading-progress">
    <b className="lr-reading-card__title" aria-hidden="true">{t('longreadReader.progressTitle')}</b>
    <progress id={`${tocId}-progress`} value={completion.completedCount} max={completion.requiredCount} />
    <label htmlFor={`${tocId}-progress`}>{t('longreadReader.progress', { completed: completion.completedCount, total: completion.requiredCount })}</label>
  </div>;
}

/** Why some chapters are still closed. */
function LockedNote({ data, access, id }: { data: LongreadReaderDocument; access: ChapterAccess; id: string }) {
  const { t } = useTranslation();
  if (data.chapters.every((item) => access.allowed.has(item.anchor))) return null;
  return <p className="lr-locked-explanation" id={id}>
    {access.prerequisite
      ? t(data.completion ? 'longreadReader.unlockAfterCompletion' : 'longreadReader.unlockAfterReading', { chapter: access.prerequisite.title })
      : t('longreadReader.unlockPrevious')}
  </p>;
}

/** Progress, the list of chapters, the contents of the chapter, search and printing. */
export function ReaderSidebar({ data, chapter, access, busy, contents, hasToc, tocId, tocOpen, onToggleToc, navigate, onGo }: SidebarProps) {
  const { t } = useTranslation();
  const lockedDescriptionId = `${tocId}-locked`;
  const canPrint = !data.preview && data.settings.allowPrint === true;
  return <>
    <div className="lr-reading-card">
      <ProgressBar completion={data.completion} tocId={tocId} />
      <p className="lr-reading-card__label">{t('longreadReader.contents')}</p>
      <nav className="lr-reading-chapters" aria-label={t('longread.chapters')}>
        <ol role="list">
          {data.chapters.map((item) => <ChapterButton key={item.anchor} item={item} current={item === chapter} locked={!access.allowed.has(item.anchor)}
            done={access.completed.has(item.anchor)} busy={busy} lockedDescriptionId={lockedDescriptionId} navigate={navigate} />)}
        </ol>
      </nav>
      <LockedNote data={data} access={access} id={lockedDescriptionId} />
      {hasToc && <>
        <button className="admin-btn admin-btn--secondary lr-reading-toggle" style={control} type="button" aria-controls={tocId} aria-expanded={tocOpen} onClick={onToggleToc}>{t(tocOpen ? 'longreadReader.hideContents' : 'longreadReader.showContents')}</button>
        <nav className="lr-reading-contents" id={tocId} hidden={!tocOpen} aria-label={t('longreadReader.contents')}><Contents entries={contents} chapter={chapter} busy={busy} navigate={navigate} /></nav>
      </>}
    </div>
    {/* PR 593 mounts the search control and the reader's saved places here. */}
    {!data.preview && <div className="lr-reading-tools">
      <div data-reader-search=""><ReaderSearch chapters={data.chapters} onGo={onGo} /></div>
      {canPrint && <button className="admin-btn admin-btn--secondary" style={control} type="button" disabled={busy} onClick={() => window.print()}>{t('longreadReader.printChapter')}</button>}
    </div>}
  </>;
}
