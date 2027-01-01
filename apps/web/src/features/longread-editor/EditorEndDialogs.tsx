import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '../../shared/ConfirmDialog.js';
import { Dialog } from '../../shared/ui.js';
import { BlockGallery } from './BlockGallery.js';
import { action } from './editorButtons.js';
import type { EditorModel } from './useEditorModel.js';

/** Removing a chapter or a block, unless someone else took it meanwhile. */
function RemoveDialog({ m }: { m: EditorModel }) {
  const { t } = useTranslation();
  const { remove, editor, presence } = m;
  const confirm = () => {
    if (!remove) return;
    if (remove.block ? m.blockLock(remove.block) : presence.lock('chapter', editor.serverId(remove.chapter))) { m.setRemove(null); return; }
    editor.change((doc) => ({ chapters: remove.block ? doc.chapters.map((item) => item.key === remove.chapter ? { ...item, blocks: item.blocks.filter((b) => b.key !== remove.block) } : item) : doc.chapters.length > 1 ? doc.chapters.filter((item) => item.key !== remove.chapter) : doc.chapters })); m.setRemove(null);
  };
  return <ConfirmDialog open={!!remove} title={t('longread.deleteTitle')} message={t('longread.deleteMessage')} confirmLabel={t('longread.delete')} cancelLabel={t('longread.cancel')} danger onCancel={() => m.setRemove(null)} onConfirm={confirm} />;
}

/** The unsaved text, to copy by hand when saving failed. */
function RecoveryDialog({ m }: { m: EditorModel }) {
  const { t } = useTranslation();
  const input = useRef<HTMLTextAreaElement>(null);
  const close = () => m.setRecovery(null);
  const copy = () => { input.current?.select(); void navigator.clipboard?.writeText(m.recovery ?? '').then(() => m.setCopied(true)).catch(() => m.setCopied(false)); };
  return <Dialog open={m.recovery !== null} onClose={close} labelledBy="lr-recovery-title" className="admin-dialog" initialFocusRef={input}>
    <h2 id="lr-recovery-title">{t('longread.copyEdits')}</h2>
    <label htmlFor="lr-recovery">{t('longread.recoveryHelp')}</label>
    <textarea style={{ width: '100%' }} id="lr-recovery" ref={input} readOnly value={m.recovery ?? ''} rows={12} />
    {action(t('longread.copy'), copy)}
    {m.copied && <p role="status">{t('longread.copied')}</p>}
    {action(t('longread.close'), close)}
  </Dialog>;
}

export function EditorEndDialogs({ m }: { m: EditorModel }) {
  const commented = (id: string) => { const found = m.chapters.flatMap((item) => item.blocks).find((item) => m.editor.serverId(item.key) === id); return found && m.label(found); };
  return <>
    {m.comments.dialog(commented)}{m.keeper.dialog}<BlockGallery longreadId={m.initial.longreadId} {...m.gallery} open={m.gallery !== null} onClose={() => m.setGallery(null)} onInsert={m.insertFromGallery} onInsertTemplate={m.insertTemplate} templateRoom={m.available} />
    <RemoveDialog m={m} />
    <RecoveryDialog m={m} />
  </>;
}
