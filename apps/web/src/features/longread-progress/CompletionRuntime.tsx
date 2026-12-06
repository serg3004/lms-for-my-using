import { createContext, useContext, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { continueContentSchema, type CompletionReason, type LongreadCompletion } from '@lms/shared/longread-progress';
import { completeLongreadChapter, getPublishedLongread, type LongreadReaderDocument } from '../../shared/api/longreads.js';
import { ApiClientError } from '../../shared/apiClient.js';
import { reportReaderInteraction } from '../longread-reader/readerInteractionEvent.js';

const errorKey = (cause: unknown) => cause instanceof ApiClientError && cause.status === 409 ? 'longreadProgress.changed' : 'longreadProgress.failed';
type Reward = 'chapter' | 'longread';
type Runtime = { offline: boolean; reward: Reward | null; data: LongreadReaderDocument; busy: boolean; action: (blockId?: string, onSuccess?: () => void) => Promise<void>; refresh: () => Promise<void> };
const Context = createContext<Runtime | null>(null);
export const useCompletion = () => useContext(Context);
export function CompletionReasons({ reasons }: { reasons: CompletionReason[] }) {
  const { t } = useTranslation();
  const unique = [...new Map(reasons.map((r) => [r.code, r])).values()];
  return <ul>{unique.map((reason) => <li key={reason.code}>{t(reason.code === 'pending_review' ? 'assessmentReview.pending' : `longreadProgress.reasons.${reason.code}`, { count: reason.remainingSeconds ?? 0 })}</li>)}</ul>;
}
export function CompletionRuntime({ data, onUpdate, onCompleteOffline, onPreviewAction, children }: { data: LongreadReaderDocument; onPreviewAction?: (step: { blockId?: string }) => Promise<void> | void; onUpdate?: (value: LongreadReaderDocument) => void; onCompleteOffline?: () => Promise<void>; children: ReactNode }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState(''); const inFlight = useRef(false), active = useRef(true), latest = useRef(data), reads = useRef(0); latest.current = data;
  const { t } = useTranslation();
  const [reward, setReward] = useState<Reward | null>(null);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  useEffect(() => { reads.current++; setError(''); setReward(null); }, [data.lessonId, data.version, data.navigation.chapter, data.preview, data.language?.requested]);
  const isCurrent = useCallback((doc: LongreadReaderDocument, request: number) => active.current && request === reads.current && latest.current.lessonId === doc.lessonId && latest.current.version === doc.version && latest.current.navigation.chapter === doc.navigation.chapter && latest.current.preview === doc.preview && latest.current.language?.requested === doc.language?.requested, []);
  const refresh = useCallback(async () => {
    const doc = latest.current;
    if (doc.preview || !doc.completion || !onUpdate || inFlight.current) return;
    const request = ++reads.current;
    try { const next = await getPublishedLongread(doc.lessonId, doc.navigation.chapter, undefined, doc.language?.requested); if (isCurrent(doc, request) && !inFlight.current && next.version === doc.version) { setError(''); onUpdate(next); } }
    catch (cause) { if (isCurrent(doc, request) && !inFlight.current) setError(errorKey(cause)); }
  }, [onUpdate, isCurrent]);
  const currentReasons = data.completion?.chapters.find((c) => c.anchor === data.navigation.chapter)?.reasons;
  const timed = currentReasons?.some((reason) => reason.code === 'time');
  const external = currentReasons?.some((reason) => reason.code === 'pending_review' || reason.code === 'file_unavailable');
  useEffect(() => {
    if (!timed || data.preview || onCompleteOffline) return;
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void refresh(); }, 3000);
    return () => clearInterval(timer);
  }, [timed, data.preview, refresh, onCompleteOffline]);
  useEffect(() => {
    if (!external || data.preview || onCompleteOffline) return;
    const recheck = () => { if (document.visibilityState === 'visible') void refresh(); };
    document.addEventListener('visibilitychange', recheck);
    return () => document.removeEventListener('visibilitychange', recheck);
  }, [external, data.preview, refresh, onCompleteOffline]);
  const action = async (blockId?: string, onSuccess?: () => void) => {
    if (data.preview) { if (data.completion && onPreviewAction && !inFlight.current) { inFlight.current = true; setBusy(true); try { await onPreviewAction(blockId ? { blockId } : {}); onSuccess?.(); } finally { inFlight.current = false; if (active.current) setBusy(false); } } return; }
    if (inFlight.current || data.version === null) return;
    inFlight.current = true; const request = ++reads.current; setBusy(true); setError('');
    try {
      if (onCompleteOffline) {
        if (!blockId) await onCompleteOffline();
        return;
      }
      const anchor = data.navigation.chapter;
      const next = await completeLongreadChapter(data.lessonId, { version: data.version, chapter: anchor, ...(blockId ? { blockId } : {}), ...(data.language ? { language: data.language.requested } : {}) });
      if (isCurrent(data, request)) {
        const wasDone = data.completion?.chapters.find((chapter) => chapter.anchor === anchor)?.completedAt;
        const isDone = next.completion?.chapters.find((chapter) => chapter.anchor === anchor)?.completedAt;
        if (!wasDone && isDone) setReward(next.completion?.completed && !data.completion?.completed ? 'longread' : 'chapter');
        onSuccess?.();
        onUpdate?.(next);
      }
    }
    catch (cause) { if (isCurrent(data, request)) setError(onCompleteOffline ? 'longreadOffline.localFailed' : errorKey(cause)); }
    finally { inFlight.current = false; if (active.current) setBusy(false); }
  };
  return <Context.Provider value={{ data, busy, action, refresh, reward, offline: !!onCompleteOffline }}>{children}{error && <div role="alert"><p>{t(error)}</p>{!onCompleteOffline && <button type="button" className="admin-btn admin-btn--secondary" onClick={() => void refresh()}>{t('longread.retry')}</button>}</div>}</Context.Provider>;
}
export function ContinueBlock({ blockId, content }: { blockId?: string; content?: unknown }) {
  const runtime = useCompletion(), { t } = useTranslation();
  if (!runtime) return null;
  // PR 555: an old button has no text and no colour and looks as before.
  const parsed = continueContentSchema.safeParse(content ?? {}), look = parsed.success ? parsed.data : {} as { label?: string; color?: 'primary' | 'secondary' | 'danger' };
  const { data, busy, action } = runtime, gate = data.completion?.chapters.find((c) => c.anchor === data.navigation.chapter)?.gates.find((g) => g.blockId === blockId);
  return <section aria-label={t('longreadProgress.continue')} style={{ marginBlock: 24 }}>
    {gate && <CompletionReasons reasons={gate.reasons} />}
    <button type="button" className={`admin-btn admin-btn--${look.color ?? 'primary'}`} style={{ minHeight: 44 }} disabled={runtime.offline || busy || (data.preview && !data.completion ? false : !gate || gate.passed || !!gate.reasons.length)} onClick={(event) => { const button = event.currentTarget; void action(blockId, () => reportReaderInteraction(button, 'step')); }}>{gate?.passed ? t('longreadProgress.continued') : look.label || t('longreadProgress.continue')}</button>
    {data.preview && !gate && <p>{t('longreadProgress.preview')}</p>}
    {runtime.offline && !gate?.passed && <p role="note">{t('longreadOffline.gate')}</p>}
  </section>;
}
export function CompletionStatus({ completion, currentAnchor, report = false, reward = false }: { completion: LongreadCompletion; currentAnchor?: string; report?: boolean; reward?: boolean }) {
  const { t } = useTranslation(), runtime = useCompletion();
  const current = completion.chapters.find((c) => c.anchor === currentAnchor), reasons = current ? current.reasons : completion.chapters.filter((c) => c.required && !c.completedAt).flatMap((c) => c.reasons);
  const celebration = reward ? runtime?.reward : null;
  return <section aria-label={t('longreadProgress.status')} style={{ marginBlock: 16, overflowWrap: 'anywhere', whiteSpace: 'normal', maxWidth: '100%' }}>
    {report && <>
      <h3>{t(completion.completed ? 'longreadProgress.done' : 'longreadProgress.incomplete')}</h3>
      <p>{t('longreadProgress.summary', { completed: completion.completedCount, total: completion.requiredCount, percentage: completion.percentage, version: completion.version })}</p>
    </>}
    {report ? <ul>{completion.chapters.map((chapter) => <li key={chapter.anchor}><strong>{chapter.title ?? chapter.anchor}</strong> · {t(chapter.completedAt ? 'longreadProgress.done' : 'longreadProgress.incomplete')}{chapter.required ? ` · ${t('longreadExercises.required')}` : ''}<CompletionReasons reasons={chapter.reasons} /></li>)}</ul> : reasons.length > 0 && <CompletionReasons reasons={reasons} />}
    {!report && runtime && current && <>
      {current.completedAt
        ? <p role="status" className={celebration ? 'lr-chapter-reward' : undefined}>
          {celebration ? t(`longreadPresentation.celebrate.${celebration}`) : t('longreadProgress.chapterDone')}
        </p>
        : <button type="button" className="admin-btn admin-btn--primary" style={{ minHeight: 44 }} disabled={runtime.busy || !!reasons.length} onClick={() => void runtime.action()}>{t('longreadProgress.completeChapter')}</button>}
    </>}
  </section>;
}
