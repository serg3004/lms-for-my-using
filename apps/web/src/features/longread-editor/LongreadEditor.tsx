import { useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { LongreadMediaContext } from '../longread-files/Media.js';
import { MediaPlaybackProvider } from '../longread-media/MediaPlayback.js';
import { sectionColorTokens } from '../longread-reader/SectionBlock.js';
import { ChapterNav } from './ChapterNav.js';
import { EditorCanvas } from './EditorCanvas.js';
import { action, focusBlock } from './editorButtons.js';
import { EditorEndDialogs } from './EditorEndDialogs.js';
import { EditorHeader } from './EditorHeader.js';
import { EditorInspector } from './EditorInspector.js';
import { EditorPlaceDialogs } from './EditorPlaceDialogs.js';
import { EditorPreview } from './EditorPreview.js';
import { EditorToolDialogs } from './EditorToolDialogs.js';
import { useEditorModel, type EditorModel, type EditorSource } from './useEditorModel.js';
import './editor.css';

/** Escape closes the panel of the block; Ctrl+Z and Ctrl+Y undo and redo. Open windows keep their own keys. */
function shortcuts(m: EditorModel) {
  return (event: KeyboardEvent) => {
    if (event.target instanceof Element && event.target.closest('dialog[open]')) return;
    if (event.key === 'Escape' && m.blockPanelVisible && !event.defaultPrevented) {
      m.closeBlockPanel();
      return;
    }
    const key = event.key.toLowerCase();
    if (!(event.ctrlKey || event.metaKey) || event.altKey || (key !== 'z' && key !== 'y')) return;
    event.preventDefault();
    if (event.shiftKey || key === 'y') m.editor.redo(); else m.editor.undo();
  };
}

/** Saving did not work: what happened and how to keep the text. */
function SaveProblem({ m }: { m: EditorModel }) {
  const { t } = useTranslation();
  const { status } = m.editor;
  if (status !== 'error' && status !== 'conflict' && status !== 'invalid') return null;
  return <section className="lr-warning" role="alert">
    <p>{t(`longread.messages.${status}`)}</p>
    {status === 'conflict' && action(t('longread.reload'), () => { if (window.confirm(t('longread.discard'))) m.reload(); })}
    {action(t('longread.copyEdits'), () => { m.setRecovery(m.editor.recovery()); m.setCopied(false); })}
  </section>;
}

function EditorLayout({ m, device }: { m: EditorModel; device: string }) {
  const { editor, presence, chapter } = m;
  return <div className="lr-layout">
    <ChapterNav chapters={m.chapters} chapter={chapter} blockKey={m.blockKey} editorOf={(key) => presence.lock('chapter', editor.serverId(key))?.name} canAddBlock={m.available > 0}
      onOpen={(item) => { presence.clear(); m.setChapterKey(item.key); m.setBlockKey(item.blocks[0]?.key ?? null); }} onMove={m.moveChapter}
      onAddChapter={(next) => { editor.change((doc) => ({ chapters: [...doc.chapters, next] })); m.setChapterKey(next.key); m.setBlockKey(null); }}
      onAddBlock={() => m.openGallery(chapter.blocks.length)} onQuickAdd={m.quickAdd} onSelectBlock={(key) => { m.selectBlock(key, false); focusBlock(key); }} />
    <EditorCanvas m={m} device={device} />
    <EditorInspector m={m} />
  </div>;
}

/** The longread editor with its document, chosen chapter and windows. */
export function LongreadEditor(source: EditorSource) {
  const m = useEditorModel(source);
  const [device, setDevice] = useState<'desktop' | 'tablet' | 'phone'>('desktop');
  return <MediaPlaybackProvider><LongreadMediaContext.Provider value={{ lessonId: m.lessonId, version: null }}><div className="lr-editor" style={sectionColorTokens} onKeyDownCapture={shortcuts(m)}>
    <EditorHeader m={m} device={device} onDevice={setDevice} />
    <EditorToolDialogs m={m} />
    <EditorPlaceDialogs m={m} />
    <SaveProblem m={m} />
    <EditorPreview m={m} />
    <EditorLayout m={m} device={device} />
    <EditorEndDialogs m={m} />
  </div></LongreadMediaContext.Provider></MediaPlaybackProvider>;
}
