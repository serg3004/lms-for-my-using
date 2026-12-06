import { useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { getLongreadPreview, type LongreadReaderDocument } from '../../shared/api/longreads.js';
import { useAsyncData } from '../../shared/useAsyncData.js';
import { PageState } from '../../shared/ui.js';
import { themeStyleFor } from '../../shared/theme.js';
import { LongreadReader } from './LongreadReader.js';
import { PREVIEW_DEVICE_WIDTH, type PreviewDevice, type PreviewTheme } from './previewPrefs.js';

/** `target` is a lesson id or `longreadTarget(id)`. */
export default function LongreadPreview({ target, chapterId, device = 'desktop', theme = 'light', check = false }: { target: string; chapterId?: string; device?: PreviewDevice; theme?: PreviewTheme; check?: boolean }) {
  const { t } = useTranslation();
  const [local, setLocal] = useState<LongreadReaderDocument | null>(null);
  const { state, reload } = useAsyncData((signal) => getLongreadPreview(target, chapterId, signal, check), [target, chapterId, check], { error: t('longreadReader.previewError'), notFound: t('longreadReader.unavailable'), unauthenticated: t('longread.forbidden') });
  if (state.status !== 'loaded') return <PageState variant={state.status === 'loading' ? 'loading' : 'error'} message={state.status === 'loading' ? t('longreadReader.loading') : state.message} action={state.status !== 'loading' && <button type="button" onClick={() => void reload()}>{t('longread.retry')}</button>} />;
  const data = local ?? state.data;
  const framed = device !== 'desktop';
  return (
    <div className="lr-preview-stage" data-device={device}>
      <div className={framed ? 'lr-device-frame' : 'lr-device-plain'} role={framed ? 'group' : undefined} aria-label={framed ? t('longreadReader.deviceFrame', { device: t(`longreadReader.${device}`) }) : undefined}
        data-preview-theme={theme} style={{ ...themeStyleFor(theme), width: PREVIEW_DEVICE_WIDTH[device] } as CSSProperties}>
        <div className="lr-device-screen">
          <LongreadReader data={data} onNavigate={(anchor, index) => {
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
