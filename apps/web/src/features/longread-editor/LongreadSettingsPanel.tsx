import { useTranslation } from 'react-i18next';
import { CoverEditor } from '../longread-files/FileEditors.js';
import { ReaderSettings } from '../longread-reader/ReaderSettings.js';
import { ChapterBackground, ThemePanel } from '../longread-theme/ThemePanel.js';
import type { EditorModel } from './useEditorModel.js';

/** «Чтение»: the name of the chapter and how the longread is read. */
function ReadingSettings({ m }: { m: EditorModel }) {
  const { t } = useTranslation();
  const { chapter, editor, presence } = m;
  return <>
    <div inert={!!m.chapterLock} onFocusCapture={() => presence.edit('chapter', editor.serverId(chapter.key))}>
      <h3>{t('longreadPanel.thisChapter')}</h3>
      <label htmlFor="lr-chapter-name">{t('longreadPanel.chapterName')}</label>
      <input id="lr-chapter-name" maxLength={200} value={chapter.title} aria-invalid={!chapter.title.trim()} onChange={(event) => m.updateChapter((item) => ({ ...item, title: event.target.value }))} />
      <label><input type="checkbox" checked={chapter.hidden} onChange={(event) => m.updateChapter((item) => ({ ...item, hidden: event.target.checked }))} /> {t('longreadPanel.hideChapter')}</label>
    </div>
    <ReaderSettings inline target={m.target} settings={m.settings} onChange={m.patchSettings} />
    <CoverEditor lessonId={m.lessonId} label={t('longreadFiles.documentCover')} value={editor.document.settings?.cover} onChange={(cover) => m.patchSettings({ cover })} />
  </>;
}

/** «Оформление»: the theme of the longread and the look of the open chapter. */
function LookSettings({ m }: { m: EditorModel }) {
  const { t } = useTranslation();
  const { chapter, editor, presence } = m;
  return <>
    <ThemePanel lessonId={m.lessonId} theme={editor.document.settings?.theme} canSetDefault={m.isAdmin} onChange={(theme) => m.patchSettings({ theme })} />
    <div inert={!!m.chapterLock} onFocusCapture={() => presence.edit('chapter', editor.serverId(chapter.key))}>
      <CoverEditor lessonId={m.lessonId} label={t('longreadFiles.chapterCover')} value={chapter.cover} onChange={(cover) => m.updateChapter((item) => ({ ...item, cover }))} />
      <ChapterBackground value={chapter.background} onChange={(background) => m.updateChapter((item) => ({ ...item, background }))} />
    </div>
  </>;
}

export function LongreadSettingsPanel({ m }: { m: EditorModel }) {
  const { t } = useTranslation();
  return <aside id="lr-settings" hidden={!m.settingsOpen} aria-label={t('longreadReader.settings')}>
    <div hidden={m.settingsTab !== 'reading'}><ReadingSettings m={m} /></div>
    <div hidden={m.settingsTab !== 'look'}><LookSettings m={m} /></div>
  </aside>;
}
