import { useTranslation } from 'react-i18next';
import { copyBlock, insertAfter, type EditorBlock, type EditorChapter, type EditorDocument } from './model.js';
import { reorder } from './EditorSort.js';
import type { useEditorSelection } from './useEditorSelection.js';
import type { useLongreadEditor } from './useLongreadEditor.js';
import type { useLongreadPresence } from './useLongreadPresence.js';

type Editor = ReturnType<typeof useLongreadEditor>;
type Presence = ReturnType<typeof useLongreadPresence>;
type Selection = ReturnType<typeof useEditorSelection>;
type Parts = { editor: Editor; presence: Presence; selection: Selection; initialSettings: NonNullable<EditorDocument['settings']> };

/** Changes of the document made from the open chapter: blocks, chapters and the settings of the longread. */
export function useEditorActions({ editor, presence, selection, initialSettings }: Parts) {
  const { t } = useTranslation();
  const { chapters, chapter, blockLock, setChapterKey, setBlockKey } = selection;
  const blockCount = chapters.reduce((sum, item) => sum + item.blocks.length, 0);
  const chapterIndex = chapters.findIndex((item) => item.key === chapter.key);
  function updateChapter(update: (value: EditorChapter) => EditorChapter) {
    editor.change((doc) => ({ chapters: doc.chapters.map((item) => item.key === chapter.key ? update(item) : item) }));
  }
  function updateBlock(key: string, update: (value: EditorBlock) => EditorBlock) {
    if (blockLock(key)) return;
    presence.edit('block', editor.serverId(key));
    updateChapter((item) => ({ ...item, blocks: item.blocks.map((block) => block.key === key ? update(block) : block) }));
  }
  function duplicateBlock(block: EditorBlock) {
    const copy = copyBlock(block);
    updateChapter((item) => ({ ...item, blocks: insertAfter(item.blocks, block.key, copy) }));
    setBlockKey(copy.key);
  }
  function duplicateChapter() {
    const next = { ...chapter, key: crypto.randomUUID(), title: t('longread.copyName', { name: chapter.title }).slice(0, 200), blocks: chapter.blocks.map(copyBlock) };
    editor.change((doc) => ({ chapters: [...doc.chapters.slice(0, chapterIndex + 1), next, ...doc.chapters.slice(chapterIndex + 1)] })); setChapterKey(next.key); setBlockKey(next.blocks[0]?.key ?? null);
  }
  return {
    blockCount, chapterIndex, updateChapter, updateBlock, duplicateBlock, duplicateChapter,
    available: Math.min(1000 - chapter.blocks.length, 5000 - blockCount),
    canDuplicate: chapters.length < 200 && blockCount + chapter.blocks.length <= 5000,
    moveChapter(key: string, destination: number | string) { if (presence.lock('chapter', editor.serverId(key))) return; editor.change((doc) => ({ chapters: reorder(doc.chapters, key, destination) })); },
    moveBlock(key: string, destination: number | string) { if (blockLock(key)) return; updateChapter((item) => ({ ...item, blocks: reorder(item.blocks, key, destination) })); },
    toggleChapterHidden() { presence.edit('chapter', editor.serverId(chapter.key)); updateChapter((item) => ({ ...item, hidden: !item.hidden })); },
    /** Moves the block to the end of another chapter and opens that chapter. */
    sendToChapter(block: EditorBlock, destination: string) {
      editor.change((doc) => ({ chapters: doc.chapters.map((item) => item.key === destination ? { ...item, blocks: [...item.blocks, block] } : item.key === chapter.key ? { ...item, blocks: item.blocks.filter((b) => b.key !== block.key) } : item) })); setChapterKey(destination);
    },
    patchSettings(patch: Partial<NonNullable<EditorDocument['settings']>>) {
      editor.change((doc) => ({ ...doc, settings: { ...(doc.settings ?? initialSettings), ...patch } }));
    },
  };
}
