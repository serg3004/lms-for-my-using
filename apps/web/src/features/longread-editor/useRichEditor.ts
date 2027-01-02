import { useEffect, useLayoutEffect, useState, type RefObject } from 'react';
import { Extension, type Editor } from '@tiptap/core';
import { useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Plugin } from '@tiptap/pm/state';
import type { TFunction } from 'i18next';
import { clipboardText, fromRichDocument, inlineNodes, listDepth, toRichDocument } from './richText.js';
import { safeHref, type EditorBlock } from './model.js';
import { AlignExtension, StyleMark, type useFormattingWindow } from '../../shared/FormattingWindow.js';

const DepthLimit = Extension.create({
  name: 'longreadDepthLimit',
  addProseMirrorPlugins() { return [new Plugin({ filterTransaction: (transaction) => !transaction.docChanged || listDepth(transaction.doc.toJSON()) <= 3 })]; },
});

/** Browser HTML is never inserted: the clipboard arrives as plain text. */
function pasteText(event: ClipboardEvent, editor: Editor | null) {
  event.preventDefault();
  const text = clipboardText(event.clipboardData?.getData('text/plain') ?? '', event.clipboardData?.getData('text/html') ?? '');
  if (text) editor?.commands.insertContent(inlineNodes([{ text }]));
  return true;
}

type Options = {
  block: EditorBlock; onChange: (content: Record<string, unknown>) => void; t: TFunction; bare: boolean; label: string | undefined; onSlash: (() => void) | undefined;
  formatting: ReturnType<typeof useFormattingWindow>;
};

const extensions = (block: EditorBlock, bare: boolean) => [StarterKit.configure({ heading: false, blockquote: false, codeBlock: false, horizontalRule: false, strike: false, undoRedo: false,
  bulletList: block.type === 'list' && !block.content.ordered ? {} : false, orderedList: block.type === 'list' && block.content.ordered ? {} : false,
  link: { openOnClick: false, autolink: false, linkOnPaste: false, isAllowedUri: (url) => safeHref(url) }, trailingNode: false }), DepthLimit, StyleMark, ...(bare ? [] : [AlignExtension])];

/** The text editor of one block, kept in step with the block when it changes from outside (undo, someone else). */
export function useRichEditor({ block, onChange, t, bare, label, onSlash, formatting }: Options) {
  const editor: Editor | null = useEditor({
    extensions: extensions(block, bare),
    content: toRichDocument(block),
    shouldRerenderOnTransaction: true,
    editorProps: {
      attributes: { role: 'textbox', 'aria-label': label ?? t('longread.types.paragraph'), 'aria-multiline': 'true', spellcheck: 'true' },
      handleDOMEvents: { contextmenu: (_view, event) => formatting.handleContextMenu(event), keydown: (_view, event) => formatting.handleKeyDown(event) },
      handleTextInput: (view, from, to, text) => {
        if (!onSlash || text !== '/' || from !== to || view.state.doc.resolve(from).parent.content.size !== 0) return false;
        onSlash();
        return true;
      },
      handlePaste: (_view, event) => pasteText(event, editor),
      handleDrop: () => true,
    },
    onUpdate: ({ editor: current }) => onChange(fromRichDocument(current.getJSON(), block)),
  });
  useEffect(() => {
    if (editor && JSON.stringify(fromRichDocument(editor.getJSON(), block)) !== JSON.stringify(block.content)) editor.commands.setContent(toRichDocument(block), { emitUpdate: false });
  }, [editor, block]);
  formatting.editorRef.current = editor;
  return editor;
}

/** The formatting bar floats over the selected text (as in the mockup); it is only visually hidden otherwise, so the keyboard still reaches it. */
export function useFloatingBar(editor: Editor | null, wrapRef: RefObject<HTMLDivElement | null>, { block, bare }: { block: EditorBlock; bare: boolean }) {
  const [focused, setFocused] = useState(false), [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const selection = editor?.state.selection;
  const open = Boolean(editor) && !bare && focused && Boolean(selection && (!selection.empty || block.type === 'list'));
  useLayoutEffect(() => {
    if (!editor || !open || !wrapRef.current) return;
    try {
      const caret = editor.view.coordsAtPos(editor.state.selection.from), box = wrapRef.current.getBoundingClientRect();
      setPosition({ top: caret.top - box.top, left: Math.max(0, caret.left - box.left) });
    } catch { setPosition(null); }
  }, [editor, open, selection?.from, selection?.to, wrapRef]);
  return { open, position, setFocused };
}
