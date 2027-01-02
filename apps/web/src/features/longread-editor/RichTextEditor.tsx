import { useRef, useState } from 'react';
import { EditorContent } from '@tiptap/react';
import type { TFunction } from 'i18next';
import type { EditorBlock } from './model.js';
import { FormatBar, LinkForm } from './RichTextBars.js';
import { useFloatingBar, useRichEditor } from './useRichEditor.js';
import { useFormattingWindow } from '../../shared/FormattingWindow.js';

/** `bare` hides the toolbar (table cells): the same formatting window opens on a selection. */
export function RichTextEditor({ block, onChange, t, bare = false, label, onSlash }: { block: EditorBlock; onChange: (content: Record<string, unknown>) => void; t: TFunction; bare?: boolean; label?: string; onSlash?: () => void }) {
  const formatting = useFormattingWindow(false);
  const [linkOpen, setLinkOpen] = useState(false), [href, setHref] = useState(''), [linkError, setLinkError] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const editor = useRichEditor({ block, onChange, t, bare, label, onSlash, formatting });
  const { open, position, setFocused } = useFloatingBar(editor, wrapRef, { block, bare });
  if (!editor) return null;
  const toggleLink = () => { setHref(String(editor.getAttributes('link').href ?? '')); setLinkError(false); setLinkOpen(!linkOpen); };
  return <>
    <div className="lr-rich-wrap" ref={wrapRef} onFocus={() => setFocused(true)} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false); }}>
    {!bare && <FormatBar block={block} editor={editor} onLink={toggleLink} open={open} position={position} t={t} />}
    <div {...formatting.touchProps}><EditorContent className="lr-rich" style={{ fontSize: block.type === 'heading' ? `${1.75 - Number(block.content.level) * 0.2}rem` : undefined, fontWeight: block.type === 'heading' ? 700 : undefined, borderInlineStart: block.type === 'quote' ? '3px solid var(--color-primary)' : undefined, background: block.type === 'note' ? 'var(--color-accent-muted)' : undefined }} editor={editor} /></div>
    </div>
    {linkOpen && <LinkForm editor={editor} link={{ href, setHref, linkError, setLinkError }} onClose={() => setLinkOpen(false)} t={t} />}
    {formatting.windowNode}
  </>;
}
