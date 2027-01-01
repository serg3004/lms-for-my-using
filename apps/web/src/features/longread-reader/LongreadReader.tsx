import { CompletionRuntime } from '../longread-progress/CompletionRuntime.js';
import { LongreadMediaContext, type OfflineMedia } from '../longread-files/Media.js';
import { MediaPlaybackProvider } from '../longread-media/MediaPlayback.js';
import { ThemeFontFaces } from '../longread-theme/FontFaces.js';
import { lazy, Suspense, useId, useRef, useState, type ReactNode, type RefObject } from 'react';
import { MotionContext } from '../longread-motion/model.js';
import { SkipLink } from '../../shared/ui.js';
import { useTranslation } from 'react-i18next';
import type { LongreadReaderDocument } from '../../shared/api/longreads.js';
import './reader.css';
import { chapterAccess, chapterView, type ChapterViewModel } from './chapterView.js';
import { CoverImage } from './CoverImage.js';
import { ReaderHero } from './ReaderHero.js';
import { useReaderInteractions } from './useReaderInteractions.js';
import { readingStyles, useReadingPreferences } from './ReadingPreferences.js';
import { useReaderMarks } from './marks.js';
import { GlossaryProvider } from './ReaderTools.js';
import { ReaderArticle } from './ReaderArticle.js';
import { ReaderBar } from './ReaderBar.js';
import { ReaderSidebar } from './ReaderSidebar.js';
import { useChapterTurning } from './useChapterTurning.js';
import { useChapterFade, useHeadingBookmark, useJumpToBlock, useKeepTitleInPlace, useRestorePosition, useScrollPosition } from './useReaderPosition.js';
/** PR 588: the moving parts are a separate chunk, fetched only for longreads with animations turned on. */
const MotionLayer = lazy(() => import('../longread-motion/MotionLayer.js'));

type ReaderProps = {
  data: LongreadReaderDocument; busy?: boolean; scrollToChapter?: boolean; readerId?: string;
  onNavigate: (chapter: string, headingIndex?: number | null) => Promise<void> | void;
  onUpdate?: (value: LongreadReaderDocument) => void;
  offlineMedia?: OfflineMedia;
  onScrollPosition?: (fraction: number) => void;
  onCompleteOffline?: () => Promise<void>;
  onBookmark?: (chapter: string, index: number) => void;
  /** The preview with the conditions checked: a «Continue» or «Finish chapter» step, and an answered exercise. */
  onPreviewAction?: (step: { blockId?: string }) => Promise<void> | void;
  onPreviewAnswer?: (blockId: string, correct: boolean) => void;
};
type Chapter = LongreadReaderDocument['chapters'][number];

/** Colours, fonts and direction of the reader: the theme of the longread, the person's own settings over it. */
function frameProps(data: LongreadReaderDocument, view: ChapterViewModel, preferences: ReturnType<typeof useReadingPreferences>['preferences']) {
  const { look } = view;
  const { contrast, easyFont } = preferences;
  return {
    className: `longread-reader${look && !contrast ? ` ${look.className}` : look || easyFont ? ' lr-themed' : ''}`,
    dir: data.settings.direction,
    style: { minWidth: 0, width: '100%', ...look?.style, ...readingStyles(preferences), ...(contrast && { background: 'var(--color-background)', color: 'var(--color-text)' }) },
    'data-theme': contrast ? 'contrast' : undefined,
  };
}

/** What the blocks of a chapter need from around them. */
function ReaderProviders({ data, view, offlineMedia, onUpdate, onPreviewAction, onCompleteOffline, children }: Pick<ReaderProps, 'data' | 'offlineMedia' | 'onUpdate' | 'onPreviewAction' | 'onCompleteOffline'> & { view: ChapterViewModel; children: ReactNode }) {
  return <GlossaryProvider entries={data.settings.glossary}><MotionContext.Provider value={view.motion}><CompletionRuntime data={data} onUpdate={onUpdate} onPreviewAction={onPreviewAction} onCompleteOffline={onCompleteOffline}>
    <MediaPlaybackProvider key={data.lessonId}><LongreadMediaContext.Provider value={{ lessonId: data.lessonId, version: data.version, offlineMedia }}>{children}</LongreadMediaContext.Provider></MediaPlaybackProvider>
  </CompletionRuntime></MotionContext.Provider></GlossaryProvider>;
}

/** The reading settings with what the longread itself sets for those the person has not chosen. */
function useReaderSettings(data: LongreadReaderDocument, readerId?: string) {
  const reading = useReadingPreferences(data.preview ? undefined : readerId);
  const slides = reading.preferences.slides ?? data.settings.slides ?? false;
  const chapterReward = reading.preferences.chapterReward ?? data.settings.chapterReward ?? false;
  const fade = (data.settings.chapterTransition ?? (slides ? 'fade' : 'none')) === 'fade';
  return { reading, slides, chapterReward, fade };
}

/** The refs of the reader and everything that moves the page for the person. */
function useReaderPosition(props: ReaderProps, chapter: Chapter | undefined, slides: boolean, fade: boolean) {
  const { data, busy = false, scrollToChapter = false, onNavigate, onBookmark, onScrollPosition } = props;
  const chapterKey = JSON.stringify([data.lessonId, data.version, data.navigation.chapter]);
  const title = useRef<HTMLHeadingElement>(null);
  const section = useRef<HTMLElement>(null), article = useRef<HTMLElement>(null), focusAfterMove = useRef(false);
  useReaderInteractions(article, data);
  const keepTitle = useKeepTitleInPlace(title, slides);
  useChapterFade(article, chapterKey, fade);
  useRestorePosition({ chapter, navigation: data.navigation, scrollToChapter, article, title, focusAfterMove });
  useHeadingBookmark({ chapter, navigation: data.navigation, article, onBookmark });
  useScrollPosition(article, chapterKey, onScrollPosition);
  const jumpTo = useJumpToBlock(article, chapter);
  const turning = useChapterTurning({ data, busy, slides, title, focusAfterMove, onNavigate });
  async function goTo(anchor: string, blockId: string) {
    jumpTo(blockId);
    if (anchor !== chapter!.anchor) await turning.navigate(anchor);
  }
  return { title, section: section as RefObject<HTMLElement | null>, article, keepTitle, turning, goTo: (anchor: string, blockId: string) => void goTo(anchor, blockId) };
}

export function LongreadReader(props: ReaderProps) {
  const { data, busy = false, readerId, offlineMedia } = props;
  const offline = offlineMedia !== undefined;
  const [tocOpen, setTocOpen] = useState(data.settings.tableOfContents === 'expanded');
  const { reading, slides, chapterReward, fade } = useReaderSettings(data, readerId);
  const marks = useReaderMarks(data.lessonId, !offline && !data.preview && data.version !== null);
  const tocId = useId(), titleId = useId();
  const chapter = data.chapters.find((item) => item.anchor === data.navigation.chapter);
  const position = useReaderPosition(props, chapter, slides, fade);
  return chapter
    ? <ReaderFrame {...{ ...props, busy, offline, chapter, tocId, titleId, tocOpen, reading, slides, chapterReward, marks, position }} onToggleToc={() => setTocOpen(!tocOpen)} />
    : <Unavailable />;
}

function Unavailable() {
  const { t } = useTranslation();
  return <p role="alert">{t('longreadReader.unavailable')}</p>;
}

type FrameProps = ReaderProps & Omit<ReturnType<typeof useReaderSettings>, 'fade'> & {
  busy: boolean; offline: boolean; chapter: Chapter; tocId: string; titleId: string; tocOpen: boolean; onToggleToc: () => void;
  marks: ReturnType<typeof useReaderMarks>; position: ReturnType<typeof useReaderPosition>;
};

/** The chapter on the screen: title, reading settings, the side column and the article. */
function ReaderFrame(props: FrameProps) {
  const { data, chapter, busy, offline, reading, slides, chapterReward, marks, position, titleId, tocId, tocOpen, onToggleToc, onPreviewAnswer } = props;
  const { t } = useTranslation();
  const view = chapterView(data, chapter);
  const access = chapterAccess(data);
  const { title, section, article, turning, goTo } = position;
  const sidebar = <ReaderSidebar {...{ data, chapter, access, busy, tocId, tocOpen, onToggleToc }} contents={view.contents} hasToc={view.hasToc} navigate={turning.navigate} onGo={goTo} />;
  const status = access.completed.has(chapter.anchor) ? 'completed' : 'available';
  return <ReaderProviders {...props} view={view}><section ref={section} {...frameProps(data, view, reading.preferences)} aria-label={t('longreadReader.reader')}>
    <div className="lr-no-print"><SkipLink label={t('longreadAccessibility.skip')} targetId={titleId} /></div>
    <ThemeFontFaces theme={data.settings.theme} />
    <p className="ui-visually-hidden lr-no-print" role="status" aria-atomic="true">
      {t('longreadAccessibility.chapterStatus', { title: chapter.title, status: t(`longreadReader.chapterStatus.${status}`) })}
    </p>
    {view.animated && <Suspense fallback={null}><MotionLayer root={section} motion={view.motion} chapter={chapter.anchor} media={view.media} /></Suspense>}
    <ReaderHero picture={view.hero && <CoverImage image={view.hero} motion={view.motion} />} eyebrow={t('longreadPanel.chapterOf', { number: view.number, total: data.chapters.length })}
      title={chapter.title} titleId={titleId} titleRef={title} keys={slides ? 'ArrowLeft ArrowRight' : undefined} {...turning.gestures} />
    <PreviewNote data={data} />
    <ReaderBar {...{ data, chapter, offline, slides, chapterReward, reading, marks, article }} onSlidesChange={position.keepTitle} onGo={goTo} />
    <div className={`lr-print-layout lr-reading-layout${slides ? ' lr-slides' : ''}`}>
      <div className="lr-reading-sidebar lr-no-print"><SlideTools slides={slides}>{sidebar}</SlideTools></div>
      <ReaderArticle {...{ data, chapter, view, busy, offline, slides, chapterReward, article, marks, turning, onPreviewAnswer }} allowed={access.allowed} />
    </div>
  </section></ReaderProviders>;
}

function PreviewNote({ data }: { data: LongreadReaderDocument }) {
  const { t } = useTranslation();
  if (!data.preview) return null;
  return <p role="note" className="lr-reader-note lr-no-print">{t('longreadReader.previewNotice')}{data.completion && ` ${t('longreadReader.previewChecking')}`}</p>;
}

/** With slides on the side column is folded away under «Tools». */
function SlideTools({ slides, children }: { slides: boolean; children: ReactNode }) {
  const { t } = useTranslation();
  if (!slides) return children;
  return <details className="lr-slide-tools">
    <summary className="lr-reader-summary">{t('longreadPresentation.tools')}</summary>
    {children}
  </details>;
}
