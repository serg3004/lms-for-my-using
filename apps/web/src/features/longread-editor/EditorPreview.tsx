import { lazy, Suspense, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';
import { Dialog, PageState } from '../../shared/ui.js';
import { usePreviewPrefs } from '../longread-reader/previewPrefs.js';
import { PreviewToolbar } from '../longread-reader/PreviewToolbar.js';
import { StudioModeBar } from '../studio/StudioFrame.js';
import type { EditorModel } from './useEditorModel.js';

const LongreadPreview = lazy(() => import('../longread-reader/LongreadPreview.js'));

/** The chapter as the learner will see it, over the editor. */
export function EditorPreview({ m }: { m: EditorModel }) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const prefs = usePreviewPrefs();
  const [checkConditions, setCheckConditions] = useState(false);
  const closeButton = useRef<HTMLButtonElement>(null);
  const chapterId = m.editor.serverId(m.chapter.key);
  const close = () => m.setPreview(false);
  return <Dialog open={m.preview} onClose={close} labelledBy="longread-preview-title" className="admin-preview-overlay" initialFocusRef={closeButton}>
    {m.preview && <div style={{ maxWidth: 1400, marginInline: 'auto' }}>
      <StudioModeBar kind="longread" onEdit={close} /><header className="lr-preview-toolbar">
        <h2 id="longread-preview-title"><span className="ui-visually-hidden">{t('longreadReader.preview')} · </span>{m.title}</h2>
        <PreviewToolbar device={prefs.device} theme={prefs.theme} onDevice={prefs.setDevice} onTheme={prefs.setTheme} check={checkConditions} onCheck={setCheckConditions}
          address={chapterId ? `${window.location.origin}${pathname}?preview=${encodeURIComponent(chapterId)}` : null} />
        <button className="admin-btn admin-btn--secondary" type="button" ref={closeButton} onClick={close}>{t('longreadReader.backToEditor')}</button>
      </header>
      <Suspense fallback={<PageState variant="loading" message={t('longreadReader.loading')} />}>
        <LongreadPreview check={checkConditions} device={prefs.device} theme={prefs.theme} target={m.target} chapterId={chapterId} />
      </Suspense>
    </div>}
  </Dialog>;
}
