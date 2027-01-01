import { longreadLanguageSchema, type LongreadLanguage } from '@lms/shared/longread-translations';
import { useSession } from '../../shared/session.js';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiClientError } from '../../shared/apiClient.js';
import { getPublishedLongread, saveReadingPosition, type LongreadReaderDocument } from '../../shared/api/longreads.js';
import { PageState } from '../../shared/ui.js';
import { DownloadChapter } from '../longread-offline/DownloadChapter.js';
import { syncOfflineProgress } from '../../shared/offline/readingSync.js';
import { LongreadReader } from './LongreadReader.js';
import { chapterHash, readHash } from './model.js';
import './print.css';

/** `lessonId` is a lesson of a course, or `longread:<id>` for a longread read on its own (PR 552), where `back` is the way out. */
export default function LongreadLessonReader({ lessonId, title, courseId, courseTitle, back }: { lessonId: string; title: string; courseId?: string; courseTitle?: string; back?: { href: string; label: string } }) {
  const { t } = useTranslation();
  const { currentUser } = useSession();
  const userId = currentUser?.id;
  const place = useCallback((doc: LongreadReaderDocument): LongreadReaderDocument => (doc.lessonId as string | null) ? doc : { ...doc, lessonId }, [lessonId]);
  const [data, setData] = useState<LongreadReaderDocument | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState(''), [bookmarkFailed, setBookmarkFailed] = useState(false);
  const [scrollToChapter, setScrollToChapter] = useState(false);
  const isNavigating = useRef(false);
  const current = useRef(data); current.current = data;
  const pending = useRef<AbortController | null>(null), bookmarkRequest = useRef<AbortController | null>(null);
  type Target = { chapter: string; index?: number | null; language?: LongreadLanguage };
  const retryTarget = useRef<Target | null>(null);
  const load = useCallback(async (target?: Target) => {
    pending.current?.abort(); bookmarkRequest.current?.abort();
    const controller = new AbortController(); pending.current = controller;
    isNavigating.current = true; setBusy(true); setError(''); retryTarget.current = target ?? null;
    try {
      if (!target && userId) await syncOfflineProgress(userId);
      if (controller.signal.aborted) return;
      const hash = readHash(window.location.hash);
      const active = current.current?.lessonId === lessonId ? current.current : null;
      const language = target?.language ?? active?.language?.requested;
      const original = target && active ? active : await getPublishedLongread(lessonId, hash.chapter, controller.signal, language);
      if (original.version === null) throw new Error('Invalid published version');
      const saved = await saveReadingPosition(lessonId, { version: original.version, chapter: target?.chapter ?? original.navigation.chapter,
        headingIndex: target ? target.index : hash.chapter ? hash.headingIndex ?? null : original.navigation.headingIndex,
        scrollFraction: !target && !hash.chapter ? original.navigation.scrollFraction : undefined, mode: 'navigate', ...(language ? { language } : {}) }, controller.signal);
      if (controller.signal.aborted) return;
      setScrollToChapter(!target && !!hash.chapter && hash.headingIndex === undefined);
      setData(place(saved)); setBookmarkFailed(false);
      const url = chapterHash(saved.navigation.chapter, saved.navigation.headingIndex);
      if (target && !target.language) window.history.pushState(null, '', url); else window.history.replaceState(null, '', url);
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof ApiClientError && [403, 404].includes(cause.status) ? t('longreadReader.unavailable') : t('longreadReader.loadError'));
    } finally { if (!controller.signal.aborted) { isNavigating.current = false; setBusy(false); } }
  }, [lessonId, place, t, userId]);
  useEffect(() => {
    void load(); const restore = () => void load();
    window.addEventListener('popstate', restore); window.addEventListener('hashchange', restore);
    return () => { pending.current?.abort(); bookmarkRequest.current?.abort(); window.removeEventListener('popstate', restore); window.removeEventListener('hashchange', restore); };
  }, [load]);
  const bookmark = useCallback((chapter: string, index: number) => {
    const doc = current.current;
    if (!doc || doc.version === null || isNavigating.current || chapter !== doc.navigation.chapter) return;
    bookmarkRequest.current?.abort(); const controller = new AbortController(); bookmarkRequest.current = controller;
    void saveReadingPosition(lessonId, { version: doc.version, chapter, headingIndex: index, mode: 'bookmark', ...(doc.language ? { language: doc.language.requested } : {}) }, controller.signal).then(() => {
      if (!controller.signal.aborted) { setBookmarkFailed(false); window.history.replaceState(null, '', chapterHash(chapter, index)); }
    }).catch((cause: unknown) => { if (!controller.signal.aborted && !(cause instanceof ApiClientError && cause.status === 409)) setBookmarkFailed(true); });
  }, [lessonId]);
  if (!data) return <PageState variant={error ? 'error' : 'loading'} message={error || t('longreadReader.loading')} action={error && <button type="button" onClick={() => void load()}>{t('longread.retry')}</button>} />;
  const canPrint = data.settings.allowPrint === true;
  const language = data.language;
  const languageName = (value: LongreadLanguage) => t(`longreadTranslations.languages.${value}`);
  return <div className={`lr-print-page${canPrint ? '' : ' lr-print-off'}`}>
    <a className="lr-no-print" href={back?.href ?? `/learn/courses/${encodeURIComponent(courseId ?? '')}`}>← {back?.label ?? courseTitle}</a>
    <div className="lr-reader-title"><h1>{title}</h1>{data.version !== null && <span className="lr-reader-version lr-no-print">{t('longreadReader.version', { number: data.version })}</span>}</div>
    {userId && !currentUser?.kiosk && import.meta.env.PROD && 'serviceWorker' in navigator && 'caches' in window && 'indexedDB' in window &&
      <DownloadChapter data={data} title={title} userId={userId} locked={busy} />}
    {language && <label className="lr-no-print">{t('longreadTranslations.readerLanguage')}{' '}
      <select value={language.requested} disabled={busy} onChange={(event) => void load({
        chapter: data.navigation.chapter, index: readHash(window.location.hash).headingIndex ?? data.navigation.headingIndex,
        language: longreadLanguageSchema.parse(event.target.value),
      })}>
        {[...new Set([...language.available, language.requested])].map((value) => <option key={value} value={value}>{languageName(value)}</option>)}
      </select>
    </label>}
    {language && !language.available.includes(language.requested) && <p role="status">{t('longreadTranslations.fallback', { language: languageName(language.primary) })}</p>}
    {error && <div className="lr-no-print" role="alert"><p>{error}</p><button type="button" onClick={() => void load(retryTarget.current ?? undefined)}>{t('longread.retry')}</button></div>}
    {busy && <p className="lr-no-print" role="status">{t('longreadReader.loading')}</p>}
    {bookmarkFailed && <p className="lr-no-print" role="status">{t('longreadReader.bookmarkFailed')}</p>}
    <LongreadReader readerId={currentUser?.id} data={data} onUpdate={(doc) => { if (!isNavigating.current) setData(place(doc)); }} busy={busy} onNavigate={(chapter, index) => load({ chapter, index })} onBookmark={bookmark} scrollToChapter={scrollToChapter} />
  </div>;
}
