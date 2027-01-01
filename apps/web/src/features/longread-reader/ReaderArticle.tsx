import type { CSSProperties, ReactNode, RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import type { LongreadReaderDocument } from '../../shared/api/longreads.js';
import { CompletionStatus } from '../longread-progress/CompletionRuntime.js';
import { ExerciseRuntime } from '../longread-exercises/ExerciseRuntime.js';
import { ReactionsProvider } from '../longread-reactions/ReactionsProvider.js';
import { ChapterFeedback } from './ChapterFeedback.js';
import type { ChapterViewModel } from './chapterView.js';
import { CoverImage } from './CoverImage.js';
import { chapterColumn, LongreadContent } from './LongreadContent.js';
import type { useReaderMarks } from './marks.js';
import { safeImage } from './model.js';
import { control } from './ReaderSidebar.js';
import { ReaderMarksContext } from './ReaderTools.js';
import { sectionColorTokens } from './SectionBlock.js';
import type { ChapterTurning } from './useChapterTurning.js';

type Chapter = LongreadReaderDocument['chapters'][number];
type ArticleProps = {
  data: LongreadReaderDocument; chapter: Chapter; view: ChapterViewModel; busy: boolean; offline: boolean;
  slides: boolean; chapterReward: boolean; allowed: Set<string>; article: RefObject<HTMLElement | null>;
  marks: ReturnType<typeof useReaderMarks>; turning: ChapterTurning;
  onPreviewAnswer?: (blockId: string, correct: boolean) => void;
};

/** The blocks of the chapter, with exercises where the reader is online. */
function ChapterBody({ data, chapter, view, offline, marks, turning, onPreviewAnswer }: ArticleProps) {
  const { t } = useTranslation();
  const body: ReactNode = <ReaderMarksContext.Provider value={offline || data.preview ? null : marks}><ReactionsProvider key={data.version} offline={offline} document={data}>
    <LongreadContent inReader offline={offline} measure={data.feedbackEnabled} wideChapter={view.wide} chapterPadding={Boolean(view.background)} blocks={chapter.blocks} chapter={chapter.anchor} allowCopy={data.settings.allowCopy} navigate={(anchor) => void turning.navigate(anchor)} t={t} />
  </ReactionsProvider></ReaderMarksContext.Provider>;
  return <div className={view.background ? 'lr-chapter-body lr-bg' : 'lr-chapter-body'} style={view.background ? { '--lr-bg': view.background } as CSSProperties : undefined}>
    {offline ? body : <ExerciseRuntime key={`${data.lessonId}:${data.version}:${data.preview}`} data={data} onPreviewAnswer={onPreviewAnswer}>{body}</ExerciseRuntime>}
    {!chapter.blocks.length && <p>{t('longreadReader.emptyChapter')}</p>}
  </div>;
}

/** The slide number and the notice that the chapter is shown in another language. */
function ArticleNotes({ data, chapter, view, slides }: ArticleProps) {
  const { t } = useTranslation();
  const column = view.wide ? chapterColumn : undefined;
  const language = data.language;
  const fallback = language?.available.includes(language.requested) && (language.fallbackCover || language.fallbackChapters.includes(chapter.anchor));
  return <>
    {slides && <p className="lr-no-print" style={column}>
      {t('longreadPresentation.slideNumber', { current: view.number, total: data.chapters.length })}
    </p>}
    {language && fallback && <p role="status" style={column}>{t('longreadTranslations.fallback', { language: t(`longreadTranslations.languages.${language.primary}`) })}</p>}
  </>;
}

/** Below the chapter: how far it is done, the feedback and the buttons to the neighbours. */
function ArticleFooter({ data, chapter, view, busy, chapterReward, allowed, turning }: ArticleProps) {
  const { t } = useTranslation();
  const column = view.wide ? chapterColumn : undefined;
  const { previousAnchor: previous, nextAnchor: next } = data.navigation;
  return <>
    {data.completion && <div className="lr-no-print" style={column}><CompletionStatus completion={data.completion} currentAnchor={chapter.anchor} reward={chapterReward} /></div>}
    {data.feedbackEnabled && data.version !== null && <div style={column}><ChapterFeedback
      key={`${data.lessonId}:${data.version}:${chapter.anchor}:${data.language?.requested ?? ''}`}
      lessonId={data.lessonId} target={{ version: data.version, chapter: chapter.anchor, language: data.language?.requested }} /></div>}
    <nav className="lr-reading-navigation lr-no-print" style={column} aria-label={t('longreadReader.navigation')}>
      <button className="admin-btn admin-btn--secondary" style={control} type="button" disabled={busy || !previous || !allowed.has(previous)} onClick={() => turning.turn(false)}>{t('longreadReader.previous')}</button>
      <button className="admin-btn admin-btn--primary" style={control} type="button" disabled={busy || !next || !allowed.has(next)} onClick={() => turning.turn(true)}>{t('longreadReader.next')}</button>
    </nav>
  </>;
}

export function ReaderArticle(props: ArticleProps) {
  const { chapter, view, article, turning } = props;
  const column = view.wide ? chapterColumn : undefined;
  const cover = safeImage(chapter.cover) && chapter.cover !== view.hero ? <CoverImage image={chapter.cover} motion={view.motion} /> : null;
  return <article className={`lr-print-article${view.wide ? ' lr-wide' : ''}`} ref={article} {...turning.gestures}
    style={{ ...sectionColorTokens, maxInlineSize: view.wide ? 'none' : undefined }}>
    <ArticleNotes {...props} />
    {cover && (view.wide ? <div style={column}>{cover}</div> : cover)}
    <ChapterBody {...props} />
    <ArticleFooter {...props} />
  </article>;
}
