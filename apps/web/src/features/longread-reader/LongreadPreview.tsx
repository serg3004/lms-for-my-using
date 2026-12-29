import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { getLongreadPreview, type LongreadPreviewCheck, type LongreadPreviewState, type LongreadReaderDocument } from '../../shared/api/longreads.js';
import { useAsyncData } from '../../shared/useAsyncData.js';
import { PageState } from '../../shared/ui.js';
import { themeStyleFor } from '../../shared/theme.js';
import { LongreadReader } from './LongreadReader.js';
import { PREVIEW_DEVICE_WIDTH, type PreviewDevice, type PreviewTheme } from './previewPrefs.js';

/**
 * `target` is a lesson id or `longreadTarget(id)`.
 * With `check` the preview acts as a reader: answers, «Continue» and «Finish chapter» are remembered by this window only
 * (the server computes the conditions from the state we send and stores nothing); closing the window forgets them.
 */
export default function LongreadPreview({ target, chapterId, device = 'desktop', theme = 'light', check = false }: { target: string; chapterId?: string; device?: PreviewDevice; theme?: PreviewTheme; check?: boolean }) {
  const { t } = useTranslation();
  const [local, setLocal] = useState<LongreadReaderDocument | null>(null);
  const [failed, setFailed] = useState(false);
  const kept = useRef<LongreadPreviewState | undefined>(undefined);
  const { state, reload } = useAsyncData((signal) => getLongreadPreview(target, chapterId, signal, check ? {} : undefined), [target, chapterId, check], { error: t('longreadReader.previewError'), notFound: t('longreadReader.unavailable'), unauthenticated: t('longread.forbidden') });
  useEffect(() => { kept.current = state.status === 'loaded' ? state.data.previewState : undefined; setLocal(null); setFailed(false); }, [state]);
  const loaded = state.status === 'loaded' ? local ?? state.data : null;
  // The draft of a standalone longread names no lesson, and files and exercises are asked for by the address the editor uses.
  const data = useMemo(() => loaded && { ...loaded, lessonId: target }, [loaded, target]);
  const current = data?.navigation.chapter;

  const step = useCallback(async (extra: Omit<LongreadPreviewCheck, 'state'>, headingIndex: number | null = null) => {
    try {
      const next = await getLongreadPreview(target, undefined, undefined, { ...(kept.current ? { state: kept.current } : {}), ...extra });
      kept.current = next.previewState;
      setLocal(headingIndex === null ? next : { ...next, navigation: { ...next.navigation, headingIndex } }); setFailed(false);
    } catch { setFailed(true); }
  }, [target]);

  // A condition that waits for time is asked again when the time is up, as the reader does.
  const wait = data?.completion?.chapters.find((item) => item.anchor === current)?.reasons.find((reason) => reason.code === 'time')?.remainingSeconds
    ?? data?.completion?.chapters.find((item) => item.anchor === current)?.gates.flatMap((gate) => gate.reasons).find((reason) => reason.code === 'time')?.remainingSeconds;
  useEffect(() => {
    if (!check || !current || wait === undefined) return;
    const timer = window.setTimeout(() => void step({ chapter: current }), wait * 1000 + 300);
    return () => window.clearTimeout(timer);
  }, [check, current, wait, step]);

  if (state.status !== 'loaded' || !data) return <PageState variant={state.status === 'loading' ? 'loading' : 'error'} message={state.status === 'loading' ? t('longreadReader.loading') : state.status === 'loaded' ? '' : state.message} action={state.status !== 'loading' && <button type="button" onClick={() => void reload()}>{t('longread.retry')}</button>} />;
  const framed = device !== 'desktop';
  const checking = check && data.completion !== undefined;
  return (
    <div className="lr-preview-stage" data-device={device}>
      <div className={framed ? 'lr-device-frame' : 'lr-device-plain'} role={framed ? 'group' : undefined} aria-label={framed ? t('longreadReader.deviceFrame', { device: t(`longreadReader.${device}`) }) : undefined}
        data-preview-theme={theme} style={{ ...themeStyleFor(theme), width: PREVIEW_DEVICE_WIDTH[device] } as CSSProperties}>
        <div className="lr-device-screen">
          {failed && <p role="alert">{t('longreadReader.previewError')}</p>}
          <LongreadReader data={data}
            onPreviewAction={checking ? (action) => step({ action: action.blockId ? 'continue' : 'complete', ...(action.blockId ? { blockId: action.blockId } : {}), chapter: data.navigation.chapter }) : undefined}
            onPreviewAnswer={checking ? (blockId, correct) => { const before = kept.current ?? { entered: {}, passed: [], completed: [], answers: {} };
              kept.current = { ...before, answers: { ...before.answers, [blockId]: correct } }; void step({ chapter: data.navigation.chapter }); } : undefined}
            onNavigate={async (anchor, index) => {
              if (checking) { await step({ chapter: anchor }, index ?? null); return; }
              const position = data.chapters.findIndex((chapter) => chapter.anchor === anchor);
              if (position < 0) return;
              setLocal({ ...data, navigation: { ...data.navigation, chapter: anchor, headingIndex: index ?? null,
                previousAnchor: data.chapters[position - 1]?.anchor ?? null, nextAnchor: data.chapters[position + 1]?.anchor ?? null } });
            }} />
        </div>
      </div>
    </div>
  );
}
