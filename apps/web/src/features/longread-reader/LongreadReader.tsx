import { CompletionRuntime, CompletionStatus } from '../longread-progress/CompletionRuntime.js';
import { ExerciseRuntime } from '../longread-exercises/ExerciseRuntime.js';
import { LongreadMediaContext, MediaImage, type OfflineMedia } from '../longread-files/Media.js';
import { MediaPlaybackProvider } from '../longread-media/MediaPlayback.js';
import { ThemeFontFaces } from '../longread-theme/FontFaces.js';
import { readBackground, themeProps } from '../longread-theme/model.js';
import { lazy, Suspense, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode, type TouchEvent } from 'react';
import { chapterMoves, MotionContext, readMotion } from '../longread-motion/model.js';
import { SkipLink } from '../../shared/ui.js';
import { useTranslation } from 'react-i18next';
import type { LongreadReaderDocument } from '../../shared/api/longreads.js';
import { chapterContents, chapterHash, headingId, safeImage, type TocEntry } from './model.js';
import './reader.css';
import { heroImage, ReaderHero } from './ReaderHero.js';
import { ChapterFeedback } from './ChapterFeedback.js';
import { ReactionsProvider } from '../longread-reactions/ReactionsProvider.js';
import { useReaderInteractions } from './useReaderInteractions.js';
import { ReadingPreferences, readingStyles, useReadingPreferences } from './ReadingPreferences.js';
import { ReadChapter } from './ReadChapter.js';
import { sectionColorTokens } from './SectionBlock.js';
import { chapterColumn, LongreadContent } from './LongreadContent.js';
import { useReaderMarks } from './marks.js';
import { GlossaryProvider, ReaderMarksContext, ReaderMarksPanel, ReaderSearch } from './ReaderTools.js';
/** PR 588: the moving parts are a separate chunk, fetched only for longreads with animations turned on. */
const MotionLayer = lazy(() => import('../longread-motion/MotionLayer.js'));
const control: CSSProperties = { minHeight: 44, maxWidth: '100%' };
export function LongreadReader({ data, busy = false, onNavigate, onBookmark, onUpdate, onPreviewAction, onPreviewAnswer, scrollToChapter = false, readerId, offlineMedia, onCompleteOffline, onScrollPosition }: {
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
}) {
  const { t } = useTranslation();
  const offline = offlineMedia !== undefined;
  const [tocOpen, setTocOpen] = useState(data.settings.tableOfContents === 'expanded');
  const reading = useReadingPreferences(data.preview ? undefined : readerId);
  const { easyFont, contrast } = reading.preferences;
  const slides = reading.preferences.slides ?? data.settings.slides ?? false;
  const chapterReward = reading.preferences.chapterReward ?? data.settings.chapterReward ?? false;
  const fade = (data.settings.chapterTransition ?? (slides ? 'fade' : 'none')) === 'fade';
  const chapterKey = JSON.stringify([data.lessonId, data.version, data.navigation.chapter]);
  const layoutOffset = useRef<number | null>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const previousChapter = useRef(chapterKey);
  const marks = useReaderMarks(data.lessonId, !offline && !data.preview && data.version !== null);
  const [jump, setJump] = useState<{ id: string; n: number } | null>(null);
  const tocId = useId(), titleId = useId();
  const chapterTitle = useRef<HTMLHeadingElement>(null);
  const section = useRef<HTMLElement>(null), article = useRef<HTMLElement>(null), focusAfterMove = useRef(false), lastRestore = useRef('');
  useReaderInteractions(article, data);
  useLayoutEffect(() => {
    if (layoutOffset.current === null) return;
    const top = chapterTitle.current?.getBoundingClientRect().top;
    if (top !== undefined && top !== layoutOffset.current) window.scrollBy(0, top - layoutOffset.current);
    layoutOffset.current = null;
  }, [slides]);
  useEffect(() => {
    const moved = previousChapter.current !== chapterKey;
    previousChapter.current = chapterKey;
    if (!moved || !fade || !article.current?.animate) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (reduced.matches) return;
    const animation = article.current.animate([{ opacity: .4 }, { opacity: 1 }], { duration: 180, easing: 'ease-out' });
    const cancel = () => animation.cancel();
    reduced.addEventListener('change', cancel);
    return () => { cancel(); reduced.removeEventListener('change', cancel); };
  }, [chapterKey, fade]);
  const chapter = data.chapters.find((item) => item.anchor === data.navigation.chapter);
  const contents = chapter ? chapterContents(chapter) : [];
  const hasToc = data.settings.tableOfContents !== 'off' && contents.length > 0;
  useEffect(() => {
    if (!chapter) return;
    const index = data.navigation.headingIndex;
    const fraction = data.navigation.scrollFraction;
    if (index === null && fraction === undefined && !scrollToChapter && !focusAfterMove.current) return;
    const key = `${chapter.anchor}:${index}:${fraction}`;
    if (!focusAfterMove.current && lastRestore.current === key) return;
    lastRestore.current = key;
    const frame = requestAnimationFrame(() => {
      const target = index !== null ? document.getElementById(headingId(chapter.anchor, index)) : chapterTitle.current;
      if (fraction !== undefined && article.current && !focusAfterMove.current) {
        const rect = article.current.getBoundingClientRect();
        window.scrollTo(0, window.scrollY + rect.top + fraction * rect.height - 80);
      } else target?.scrollIntoView({ block: 'start' });
      if (focusAfterMove.current) target?.focus({ preventScroll: true });
      focusAfterMove.current = false;
    });
    return () => cancelAnimationFrame(frame);
  }, [chapter, data.navigation.headingIndex, data.navigation.scrollFraction, scrollToChapter]);
  useEffect(() => {
    if (data.navigation.scrollFraction !== undefined || !chapter || !onBookmark || !article.current || typeof IntersectionObserver === 'undefined') return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let ready = false;
    const frame = requestAnimationFrame(() => { ready = true; });
    const observer = new IntersectionObserver((entries) => {
      if (!ready) return;
      const visible = entries.filter((entry) => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      const index = Number(visible?.target.getAttribute('data-reader-heading'));
      if (!visible || !Number.isInteger(index)) return;
      clearTimeout(timer); timer = setTimeout(() => onBookmark(chapter.anchor, index), 600);
    }, { rootMargin: '-80px 0px -45% 0px' });
    article.current.querySelectorAll('[data-reader-heading]').forEach((element) => observer.observe(element));
    return () => { observer.disconnect(); cancelAnimationFrame(frame); clearTimeout(timer); };
  }, [chapter, data.navigation.headingIndex, data.navigation.scrollFraction, onBookmark]);
  useEffect(() => {
    if (!onScrollPosition || !article.current) return;
    const node = article.current;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Ignore the initial restoration, then persist the last viewport location on page hide as well.
    let ready = false, moved = false;
    let frame = requestAnimationFrame(() => { frame = requestAnimationFrame(() => { ready = true; }); });
    const save = () => {
      if (!moved) return;
      moved = false;
      const rect = node.getBoundingClientRect();
      if (rect.height > 0) onScrollPosition(Math.round(Math.max(0, Math.min(1, (80 - rect.top) / rect.height)) * 10_000) / 10_000);
    };
    const scroll = () => {
      if (!ready) return;
      moved = true;
      clearTimeout(timer);
      timer = setTimeout(save, 250);
    };
    window.addEventListener('scroll', scroll, { passive: true });
    window.addEventListener('pagehide', save);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      window.removeEventListener('scroll', scroll);
      window.removeEventListener('pagehide', save);
    };
  }, [chapterKey, onScrollPosition]);
  /** PR 593: scrolls to a block found by search or by «My marks» once its chapter is shown, and marks it for a moment. */
  useEffect(() => {
    if (!jump || !chapter) return;
    const frame = requestAnimationFrame(() => {
      const element = article.current?.querySelector<HTMLElement>(`[data-lr-block="${CSS.escape(jump.id)}"]`);
      if (!element) return;
      setJump(null);
      element.scrollIntoView({ block: 'center' });
      element.tabIndex = -1; element.focus({ preventScroll: true });
      element.classList.add('lr-found'); setTimeout(() => element.classList.remove('lr-found'), 3000);
    });
    return () => cancelAnimationFrame(frame);
  }, [jump, chapter]);
  if (!chapter) return <p role="alert">{t('longreadReader.unavailable')}</p>;
  const look = themeProps(data.settings.theme), motion = readMotion(data.settings.theme), background = readBackground(chapter.background);
  const wideChapter = chapter.blocks.some((block) => block.type === 'section' && block.schemaVersion === 1 && !block.hidden);
  const column = wideChapter ? chapterColumn : undefined;
  const { media, animated } = chapterMoves(motion, chapter.blocks);
  const cover = (image: Parameters<typeof MediaImage>[0]['image']): ReactNode => motion?.enabled && motion.parallax ? <div data-lr-parallax=""><MediaImage image={image} /></div> : <MediaImage image={image} />;
  const completion = data.completion;
  const allowed = new Set(data.navigation.allowedAnchors);
  const completed = new Set(completion?.chapters.filter((item) => item.completedAt).map((item) => item.anchor));
  const prerequisite = completion
    ? data.chapters.find((item) => allowed.has(item.anchor) && !completed.has(item.anchor))
    : data.chapters.filter((item) => allowed.has(item.anchor)).at(-1);
  const canPrint = !data.preview && data.settings.allowPrint === true;
  const hero = heroImage(data.settings.cover, chapter.cover);
  const lockedDescriptionId = `${tocId}-locked`;
  async function navigate(anchor: string, index?: number | null) {
    if (busy || !allowed.has(anchor)) return;
    focusAfterMove.current = true; await onNavigate(anchor, index);
  }
  const previous = data.navigation.previousAnchor;
  const next = data.navigation.nextAnchor;
  function turnSlide(forward: boolean) {
    const anchor = forward ? next : previous;
    if (anchor) void navigate(anchor);
  }
  function handleSlideKey(event: KeyboardEvent<HTMLElement>) {
    if (!slides || event.target !== chapterTitle.current
      || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey
      || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
    event.preventDefault();
    turnSlide((event.key === 'ArrowRight') !== (data.settings.direction === 'rtl'));
  }
  function startSwipe(event: TouchEvent<HTMLElement>) {
    touchStart.current = null;
    if (!slides || event.touches.length !== 1 || !(event.target instanceof Element)) return;
    const control = event.target.closest('button, a, input, select, textarea, iframe, video, audio, details, pre, table, [role], [tabindex]:not([data-chapter-title]), [contenteditable]');
    if (control && event.currentTarget.contains(control)) return;
    const touch = event.touches[0]!;
    touchStart.current = { x: touch.clientX, y: touch.clientY };
  }
  function finishSwipe(event: TouchEvent<HTMLElement>) {
    const start = touchStart.current;
    touchStart.current = null;
    if (!start || event.touches.length || event.changedTouches.length !== 1 || window.getSelection()?.toString()) return;
    const touch = event.changedTouches[0]!;
    const x = touch.clientX - start.x;
    if (Math.abs(x) >= 64 && Math.abs(x) > Math.abs(touch.clientY - start.y) * 2) {
      turnSlide((x < 0) !== (data.settings.direction === 'rtl'));
    }
  }
  async function goTo(anchor: string, blockId: string) {
    setJump({ id: blockId, n: Date.now() });
    if (anchor !== chapter!.anchor) await navigate(anchor);
  }
  function toc(entries: TocEntry[]) {
    return <ul style={{ paddingInlineStart: 20 }}>{entries.map((entry) => <li key={entry.index}>
      <a href={chapterHash(chapter!.anchor, entry.index)} aria-disabled={busy || undefined} style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, overflowWrap: 'anywhere' }} onClick={(event) => { event.preventDefault(); void navigate(chapter!.anchor, entry.index); }}>{entry.label || t('longreadReader.untitledHeading')}</a>
      {entry.children.length > 0 && toc(entry.children)}
    </li>)}</ul>;
  }
  const chapterBody = <ReaderMarksContext.Provider value={offline || data.preview ? null : marks}><ReactionsProvider key={data.version} offline={offline} document={data}>
    <LongreadContent inReader offline={offline} measure={data.feedbackEnabled} wideChapter={wideChapter} chapterPadding={Boolean(background)} blocks={chapter.blocks} chapter={chapter.anchor} allowCopy={data.settings.allowCopy} navigate={(anchor) => void navigate(anchor)} t={t} />
  </ReactionsProvider></ReaderMarksContext.Provider>;
  const sidebar = <>
    <div className="lr-reading-card">
      {completion && completion.requiredCount > 0 && <div aria-live="polite" className="lr-reading-progress">
        <b className="lr-reading-card__title" aria-hidden="true">{t('longreadReader.progressTitle')}</b>
        <progress id={`${tocId}-progress`} value={completion.completedCount} max={completion.requiredCount} />
        <label htmlFor={`${tocId}-progress`}>{t('longreadReader.progress', { completed: completion.completedCount, total: completion.requiredCount })}</label>
      </div>}
      <p className="lr-reading-card__label">{t('longreadReader.contents')}</p>
      <nav className="lr-reading-chapters" aria-label={t('longread.chapters')}>
        <ol role="list">
          {data.chapters.map((item) => {
            const current = item === chapter;
            const locked = !allowed.has(item.anchor);
            const done = completed.has(item.anchor);
            const status = locked ? 'locked' : done ? 'completed' : 'available';
            return <li key={item.anchor}>
              <button className="ds-button ds-button--ghost" type="button" aria-current={current ? 'step' : undefined} aria-describedby={locked ? lockedDescriptionId : undefined} disabled={locked || busy}
                data-status={current && !done ? 'current' : status} onClick={() => !current && void navigate(item.anchor)}>
                <bdi>{item.title}</bdi>
                <small>{current && t('longreadReader.chapterCurrent')}{current && done && ' · '}{(!current || done) && t(`longreadReader.chapterStatus.${status}`)}</small>
              </button>
            </li>;
          })}
        </ol>
      </nav>
      {data.chapters.some((item) => !allowed.has(item.anchor)) && <p className="lr-locked-explanation" id={lockedDescriptionId}>
        {prerequisite
          ? t(completion ? 'longreadReader.unlockAfterCompletion' : 'longreadReader.unlockAfterReading', { chapter: prerequisite.title })
          : t('longreadReader.unlockPrevious')}
      </p>}
      {hasToc && <>
        <button className="admin-btn admin-btn--secondary lr-reading-toggle" style={control} type="button" aria-controls={tocId} aria-expanded={tocOpen} onClick={() => setTocOpen(!tocOpen)}>{t(tocOpen ? 'longreadReader.hideContents' : 'longreadReader.showContents')}</button>
        <nav className="lr-reading-contents" id={tocId} hidden={!tocOpen} aria-label={t('longreadReader.contents')}>{toc(contents)}</nav>
      </>}
    </div>
    {/* PR 593 mounts the search control and the reader's saved places here. */}
    {!data.preview && <div className="lr-reading-tools">
      <div data-reader-search=""><ReaderSearch chapters={data.chapters} onGo={(anchor, blockId) => void goTo(anchor, blockId)} /></div>
      {canPrint && <button className="admin-btn admin-btn--secondary" style={control} type="button" disabled={busy} onClick={() => window.print()}>{t('longreadReader.printChapter')}</button>}
    </div>}
  </>;
  return <GlossaryProvider entries={data.settings.glossary}><MotionContext.Provider value={motion}><CompletionRuntime data={data} onUpdate={onUpdate} onPreviewAction={onPreviewAction} onCompleteOffline={onCompleteOffline}><MediaPlaybackProvider key={data.lessonId}><LongreadMediaContext.Provider value={{ lessonId: data.lessonId, version: data.version, offlineMedia }}><section ref={section} className={`longread-reader${look && !contrast ? ` ${look.className}` : look || easyFont ? ' lr-themed' : ''}`} dir={data.settings.direction} style={{ minWidth: 0, width: '100%', ...look?.style, ...readingStyles(reading.preferences), ...(contrast && { background: 'var(--color-background)', color: 'var(--color-text)' }) }} data-theme={contrast ? 'contrast' : undefined} aria-label={t('longreadReader.reader')}>
    <div className="lr-no-print"><SkipLink label={t('longreadAccessibility.skip')} targetId={titleId} /></div>
    <ThemeFontFaces theme={data.settings.theme} />
    <p className="ui-visually-hidden lr-no-print" role="status" aria-atomic="true">
      {t('longreadAccessibility.chapterStatus', { title: chapter.title, status: t(`longreadReader.chapterStatus.${completed.has(chapter.anchor) ? 'completed' : 'available'}`) })}
    </p>
    {animated && <Suspense fallback={null}><MotionLayer root={section} motion={motion} chapter={chapter.anchor} media={media} /></Suspense>}
    <ReaderHero picture={hero && cover(hero)} eyebrow={t('longreadPanel.chapterOf', { number: data.chapters.indexOf(chapter) + 1, total: data.chapters.length })}
      title={chapter.title} titleId={titleId} titleRef={chapterTitle} keys={slides ? 'ArrowLeft ArrowRight' : undefined}
      onKeyDown={handleSlideKey} onTouchStart={startSwipe} onTouchEnd={finishSwipe} onTouchCancel={() => { touchStart.current = null; }} />
    {data.preview && <p role="note" className="lr-reader-note lr-no-print">{t('longreadReader.previewNotice')}{completion && ` ${t('longreadReader.previewChecking')}`}</p>}
    <div className="lr-reader-bar lr-no-print">
      <ReadingPreferences {...reading} slides={slides} chapterReward={chapterReward} update={(patch) => {
        if (patch.slides !== undefined && patch.slides !== slides) layoutOffset.current = chapterTitle.current?.getBoundingClientRect().top ?? null;
        reading.update(patch);
      }} />
      {!data.preview && !offline && <details className="lr-reading-preferences" data-reader-bookmarks="">
        <summary className="lr-reader-summary">{t('longreadMarks.panelTitle')}</summary>
        <ReaderMarksPanel chapters={data.chapters} title={chapter.title} state={marks} onGo={(anchor, blockId) => void goTo(anchor, blockId)} />
      </details>}
      {!data.preview && <ReadChapter key={`${data.lessonId}:${data.version}:${chapter.anchor}`} article={article} title={chapter.title} />}
    </div>
    <div className={`lr-print-layout lr-reading-layout${slides ? ' lr-slides' : ''}`}>
      <div className="lr-reading-sidebar lr-no-print">
        {slides ? <details className="lr-slide-tools">
          <summary className="lr-reader-summary">{t('longreadPresentation.tools')}</summary>
          {sidebar}
        </details> : sidebar}
      </div>
      <article className={`lr-print-article${wideChapter ? ' lr-wide' : ''}`} ref={article} onKeyDown={handleSlideKey} onTouchStart={startSwipe} onTouchEnd={finishSwipe}
        onTouchCancel={() => { touchStart.current = null; }} style={{ ...sectionColorTokens, maxInlineSize: wideChapter ? 'none' : undefined }}>
        {slides && <p className="lr-no-print" style={column}>
          {t('longreadPresentation.slideNumber', { current: data.chapters.indexOf(chapter) + 1, total: data.chapters.length })}
        </p>}
        {data.language?.available.includes(data.language.requested) && (data.language.fallbackCover || data.language.fallbackChapters.includes(chapter.anchor)) &&
          <p role="status" style={column}>{t('longreadTranslations.fallback', { language: t(`longreadTranslations.languages.${data.language.primary}`) })}</p>}
        {safeImage(chapter.cover) && chapter.cover !== hero && (wideChapter ? <div style={column}>{cover(chapter.cover)}</div> : cover(chapter.cover))}
        <div className={background ? 'lr-chapter-body lr-bg' : 'lr-chapter-body'} style={background ? { '--lr-bg': background } as CSSProperties : undefined}>
        {offline ? chapterBody : <ExerciseRuntime key={`${data.lessonId}:${data.version}:${data.preview}`} data={data} onPreviewAnswer={onPreviewAnswer}>{chapterBody}</ExerciseRuntime>}
        {!chapter.blocks.length && <p>{t('longreadReader.emptyChapter')}</p>}
        </div>
        {completion && <div className="lr-no-print" style={column}><CompletionStatus completion={completion} currentAnchor={chapter.anchor} reward={chapterReward} /></div>}
        {data.feedbackEnabled && data.version !== null && <div style={column}><ChapterFeedback
          key={`${data.lessonId}:${data.version}:${chapter.anchor}:${data.language?.requested ?? ''}`}
          lessonId={data.lessonId} target={{ version: data.version, chapter: chapter.anchor, language: data.language?.requested }} /></div>}
        <nav className="lr-reading-navigation lr-no-print" style={column} aria-label={t('longreadReader.navigation')}>
          <button className="admin-btn admin-btn--secondary" style={control} type="button" disabled={busy || !previous || !allowed.has(previous)} onClick={() => turnSlide(false)}>{t('longreadReader.previous')}</button>
          <button className="admin-btn admin-btn--primary" style={control} type="button" disabled={busy || !next || !allowed.has(next)} onClick={() => turnSlide(true)}>{t('longreadReader.next')}</button>
        </nav>
      </article>
    </div>
  </section></LongreadMediaContext.Provider></MediaPlaybackProvider></CompletionRuntime></MotionContext.Provider></GlossaryProvider>;
}
