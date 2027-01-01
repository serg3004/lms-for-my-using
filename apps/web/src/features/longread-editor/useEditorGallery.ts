import { useState } from 'react';
import { focusBlockSoon } from './editorButtons.js';
import type { EditorBlock } from './model.js';
import type { useEditorActions } from './useEditorActions.js';
import type { useEditorSelection } from './useEditorSelection.js';

type Gallery = { chapter: string; before: string | null; tab?: 'templates' };

/** Adding blocks: from the gallery at a chosen place, from a template or straight from the chapter list. */
export function useEditorGallery(selection: ReturnType<typeof useEditorSelection>, actions: ReturnType<typeof useEditorActions>) {
  const { chapter, selectBlock } = selection;
  const { available, updateChapter } = actions;
  const [gallery, setGallery] = useState<Gallery | null>(null);
  function insertBlocks(blocks: EditorBlock[]) {
    if (!gallery || gallery.chapter !== chapter.key || available < blocks.length) return false;
    const before = gallery.before;
    updateChapter((item) => {
      const index = before === null ? item.blocks.length : item.blocks.findIndex((entry) => entry.key === before);
      if (index === -1) return item;
      return { ...item, blocks: [...item.blocks.slice(0, index), ...blocks, ...item.blocks.slice(index)] };
    });
    return true;
  }
  return {
    gallery, setGallery,
    openGallery(index: number) {
      if (available > 0) setGallery({ chapter: chapter.key, before: chapter.blocks[index]?.key ?? null });
    },
    insertTemplate(blocks: EditorBlock[]) {
      if (!insertBlocks(blocks)) return;
      selectBlock(blocks[0]!.key, false);
      setGallery(null);
    },
    quickAdd(block: EditorBlock) {
      updateChapter((item) => ({ ...item, blocks: [...item.blocks, block] }));
      selectBlock(block.key);
      if (block.type !== 'image') focusBlockSoon(block.key);
    },
    insertFromGallery(block: EditorBlock) {
      if (!insertBlocks([block])) return;
      selectBlock(block.key, ['heading', 'quote', 'note', 'code'].includes(block.type));
      setGallery(null);
      if (block.type !== 'image') focusBlockSoon(block.key);
    },
  };
}
