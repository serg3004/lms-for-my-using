import { useId } from 'react';
import type { Editor } from '@tiptap/core';
import type { TFunction } from 'i18next';
import { safeHref, type EditorBlock } from './model.js';

/** How many lists the cursor is inside. */
function selectionListDepth(editor: Editor) {
  let selectedDepth = 0;
  for (let depth = 0; depth <= editor.state.selection.$from.depth; depth++) {
    const name = editor.state.selection.$from.node(depth).type.name;
    if (name === 'bulletList' || name === 'orderedList') selectedDepth++;
  }
  return selectedDepth;
}

function format(editor: Editor, kind: 'bold' | 'italic' | 'underline') {
  const chain = editor.chain().focus();
  if (kind === 'bold') chain.toggleBold().run(); else if (kind === 'italic') chain.toggleItalic().run(); else chain.toggleUnderline().run();
}

type BarProps = { editor: Editor; block: EditorBlock; t: TFunction; open: boolean; position: { top: number; left: number } | null; onLink: () => void };

export function FormatBar({ editor, block, t, open, position, onLink }: BarProps) {
  const selectedDepth = selectionListDepth(editor);
  return (
    <div className="lr-toolbar lr-fmt" role="group" aria-label={t('longread.formatting')} data-open={open ? '' : undefined} style={open && position ? ({ '--lr-fmt-top': `${position.top}px`, '--lr-fmt-left': `${position.left}px` } as React.CSSProperties) : undefined}>
      {(['bold', 'italic', 'underline'] as const).map((kind) => <button className="lr-fmt-button" type="button" key={kind} aria-pressed={editor.isActive(kind)} onClick={() => format(editor, kind)}>{t(`longread.${kind}`)}</button>)}
      <button className="lr-fmt-button" type="button" aria-pressed={editor.isActive('link')} onClick={onLink}>{t('longread.link')}</button>
      {block.type === 'list' && <>
        <button className="lr-fmt-button" type="button" disabled={!editor.can().sinkListItem('listItem') || selectedDepth >= 3} onClick={() => editor.chain().focus().sinkListItem('listItem').run()}>{t('longread.indent')}</button>
        <button className="lr-fmt-button" type="button" disabled={!editor.can().liftListItem('listItem')} onClick={() => editor.chain().focus().liftListItem('listItem').run()}>{t('longread.outdent')}</button>
      </>}
    </div>
  );
}

export type LinkState = { href: string; setHref: (href: string) => void; linkError: boolean; setLinkError: (error: boolean) => void };

export function LinkForm({ editor, t, link, onClose }: { editor: Editor; t: TFunction; link: LinkState; onClose: () => void }) {
  const { href, setHref, linkError, setLinkError } = link;
  const linkId = useId();
  const apply = () => {
    if (href && !safeHref(href)) { setLinkError(true); return; }
    const chain = editor.chain().focus().extendMarkRange('link');
    if (href) chain.setLink({ href }).run(); else chain.unsetLink().run();
    onClose();
  };
  return (
    <div className="lr-link">
      <label htmlFor={linkId}>{t('longread.linkAddress')}</label>
      <input id={linkId} value={href} maxLength={2048} aria-invalid={linkError} aria-describedby={linkError ? `${linkId}-error` : undefined} onChange={(event) => setHref(event.target.value)} />
      <button className="admin-btn admin-btn--secondary" type="button" onClick={apply}>{t('longread.apply')}</button>
      <button className="admin-btn admin-btn--secondary" type="button" onClick={onClose}>{t('longread.cancel')}</button>
      {linkError && <p id={`${linkId}-error`} role="alert">{t('longread.unsafeLink')}</p>}
    </div>
  );
}
