import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import type { EditorChapter } from './model.js';
import type { useLongreadEditor } from './useLongreadEditor.js';
import type { useLongreadPresence } from './useLongreadPresence.js';

type Editor = ReturnType<typeof useLongreadEditor>;
type Presence = ReturnType<typeof useLongreadPresence>;

/** The open chapter and block, who else holds them, and the panel with the settings beside the page. */
export function useEditorSelection(editor: Editor, presence: Presence) {
  const chapters: EditorChapter[] = editor.document.chapters;
  /** PR 587: an address with `?preview=<chapter id>` opens the editor with that chapter's preview, for a colleague who may edit it. */
  const { search } = useLocation();
  const wantedPreview = new URLSearchParams(search).get('preview');
  const wantedChapter = wantedPreview ? chapters.find((item) => item.key === wantedPreview) : undefined;
  const [chapterKey, setChapterKey] = useState((wantedChapter ?? chapters[0]!).key);
  const chapter = chapters.find((item) => item.key === chapterKey) ?? chapters[0]!;
  const [blockKey, setBlockKey] = useState<string | null>(chapter.blocks[0]?.key ?? null);
  const chapterLock = presence.lock('chapter', editor.serverId(chapter.key));
  const blockLock = (key: string) => presence.lock('block', editor.serverId(key));
  const selected = chapter.blocks.find((block) => block.key === blockKey);
  const [settingsOpen, setSettingsOpen] = useState(false), [settingsTab, setSettingsTab] = useState<'reading' | 'look'>('reading');
  const [blockPanelOpen, setBlockPanelOpen] = useState(false);
  const blockPanelVisible = blockPanelOpen && !!selected && !blockLock(selected.key) && !settingsOpen;
  const blockPanelClose = useRef<HTMLButtonElement>(null), focusPanel = useRef(false);
  useEffect(() => {
    if (!blockPanelVisible) return;
    if (focusPanel.current) blockPanelClose.current?.focus({ preventScroll: true });
    focusPanel.current = false;
    if (window.matchMedia('(width < 760px)').matches) {
      const block = document.getElementById(`lr-block-${blockKey}`);
      const sheetTop = blockPanelClose.current?.getBoundingClientRect().top ?? 0;
      const bounds = block?.getBoundingClientRect();
      if (bounds && (bounds.bottom > sheetTop || bounds.top < 0)) block?.scrollIntoView({ block: 'start' });
    }
  }, [blockPanelVisible, blockKey]);
  function selectBlock(key: string, openPanel = false) {
    if (blockLock(key)) return;
    presence.edit('block', editor.serverId(key));
    setBlockKey(key);
    setSettingsOpen(false);
    focusPanel.current = openPanel;
    setBlockPanelOpen(openPanel || window.matchMedia('(width >= 1250px)').matches);
  }
  function closeBlockPanel() {
    setBlockPanelOpen(false);
    if (selected) document.getElementById(`lr-select-${selected.key}`)?.focus();
  }
  return {
    chapters, wantedChapter, chapter, chapterKey, setChapterKey, blockKey, setBlockKey, chapterLock, blockLock, selected,
    settingsOpen, setSettingsOpen, settingsTab, setSettingsTab, blockPanelOpen, setBlockPanelOpen, blockPanelVisible, blockPanelClose,
    selectBlock, closeBlockPanel,
  };
}
