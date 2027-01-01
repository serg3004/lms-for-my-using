import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { Menu } from '../../shared/ui.js';
import { LongreadStudioHead } from '../studio/LongreadStudioHead.js';
import { action, menuAction } from './editorButtons.js';
import { Readiness } from './Readiness.js';
import type { EditorModel } from './useEditorModel.js';

/** «Ещё»: everything about the longread that is not writing it. */
function EditorMoreMenu({ m }: { m: EditorModel }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { info, saved, base, initial, exchangeId } = m;
  return <Menu label={<>{t('longreadPanel.more')} ▾</>} ariaLabel={t('longreadPanel.moreLabel')} align="end" buttonClassName="admin-btn admin-btn--secondary">
    {menuAction(t('longreadTranslations.title'), () => m.setTranslationsOpen(true), !saved)}{m.comments.menu(menuAction)}
    {info && menuAction(t('admin.longreadAssign.open'), () => m.setAssigning(true))}
    {info && menuAction(t('longreadCollaboration.title'), () => m.setCollaborating(true))}
    {exchangeId && menuAction(t('longreadExchange.share'), () => m.setSharing(true), !saved)}
    {initial.longreadId && menuAction(t('longreadTemplates.saveTitle'), () => m.setSavingTemplate(true), !saved)}
    {info && menuAction(t('longreadPanel.usedIn'), () => m.setUsedOpen(true))}
    {info && menuAction(t('longreadAnalytics.open'), () => navigate(`${base}/longreads/${info.id}/analytics`))}
    {info && base === '/admin' && menuAction(t('longreadPanel.resetProgress'), () => m.setResetOpen(true))}
  </Menu>;
}

function DeviceSwitch({ device, onDevice }: { device: string; onDevice: (next: 'desktop' | 'tablet' | 'phone') => void }) {
  const { t } = useTranslation();
  return <div className="lr-device" role="group" aria-label={t('longreadPanel.deviceLabel')}>
    {(['desktop', 'tablet', 'phone'] as const).map((item) => <button key={item} type="button" className="admin-btn admin-btn--secondary" aria-pressed={device === item} onClick={() => onDevice(item)}>{t(`longreadPanel.device.${item}`)}</button>)}
  </div>;
}

export function EditorHeader({ m, device, onDevice }: { m: EditorModel; device: string; onDevice: (next: 'desktop' | 'tablet' | 'phone') => void }) {
  const { t } = useTranslation();
  const { editor, exchangeId, chapter, chapters, publishing } = m;
  const unsaved = editor.dirty || editor.status !== 'saved';
  const cover = !!(m.settings.cover?.fileId || chapters.some((item) => item.cover?.fileId));
  return <LongreadStudioHead info={m.info} onInfo={m.setInfo} base={m.base} back={m.back} title={m.title} target={m.target} canRename={!!exchangeId} editor={editor} versionNumber={m.versionNumber} tools={{ saved: m.saved, exportable: exchangeId, onExport: () => m.setSharing(true), onTemplates: () => m.setGallery({ chapter: chapter.key, before: null, tab: 'templates' }) }}
    run={{ onOpen: () => m.setPreview(true), disabled: unsaved || chapter.hidden }}
    actions={<>
      {editor.status === 'error' && action(t('longread.retry'), editor.retry)}
      <DeviceSwitch device={device} onDevice={onDevice} />
      <EditorMoreMenu m={m} />
      <Readiness title={m.title} chapters={chapters} cover={cover} />
      {action(t(publishing ? 'longreadExercises.sending' : 'longreadExercises.publish'), () => { if (!publishing) m.setPublishOpen(true); }, publishing || m.questionBusy || unsaved, true)}
    </>} />;
}
