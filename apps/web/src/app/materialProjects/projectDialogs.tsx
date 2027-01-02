import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { FOLDER_PALETTE, type FolderColor } from '@lms/shared/constants/folder-colors';
import { FolderGlyph } from '../../shared/folders/FolderTree.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { Button } from '../../shared/ui.js';
import { WindowFrame } from '../../shared/windowFrame.js';

export { initialsOf } from './initials.js';
export { ManageDialog } from './ManageDialog.js';
export { PickerDialog } from './PickerDialog.js';

/** One window with a name: a new project, a folder, a link or a record to rename (a folder also asks for a colour, a link for the address). */
export function NameDialog({ open, title, label, placeholder, note, submitLabel, initial = '', withUrl, withColor, onClose, onSubmit }: {
  open: boolean; title: string; label: string; placeholder?: string; note?: string; submitLabel: string; initial?: string; withUrl?: boolean; withColor?: boolean;
  onClose: () => void; onSubmit: (name: string, url: string, color: FolderColor) => Promise<void>;
}) {
  const { t } = useTranslation();
  const field = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(initial);
  const [url, setUrl] = useState('');
  const [color, setColor] = useState<FolderColor>('orange');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const ids = useId();
  useEffect(() => { if (open) { setName(initial); setUrl(''); setColor('orange'); setProblem(null); } }, [open, initial]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    setProblem(null);
    try { await onSubmit(name.trim(), url.trim(), color); } catch { setProblem(t('admin.mp.saveError', 'Unable to save. Try again later.')); } finally { setBusy(false); }
  }

  return (
    <WindowFrame
      footer={<>
        <Button onClick={onClose} type="button" variant="secondary">{t('learn.cancel')}</Button>
        <Button disabled={busy} form={`${ids}-form`} type="submit" variant="primary"><LineIcon name="save" size={16} /> {submitLabel}</Button>
      </>}
      initialFocusRef={field} onClose={onClose} open={open} title={title}
    >
      <form id={`${ids}-form`} onSubmit={(event) => { void submit(event); }}>
        <div className="lr-field"><label htmlFor={`${ids}-name`}>{label}</label><input className="lr-input" id={`${ids}-name`} maxLength={120} onChange={(event) => setName(event.target.value)} placeholder={placeholder} ref={field} required value={name} /></div>
        {withUrl && <div className="lr-field"><label htmlFor={`${ids}-url`}>{t('learn.lm.urlLabel')}</label><input className="lr-input" id={`${ids}-url`} onChange={(event) => setUrl(event.target.value)} pattern="https?://.+" placeholder="https://" required type="url" value={url} /></div>}
        {withColor && <>
          <div className="lr-field">
            <span>{t('learn.folderColor')}</span>
            <div className="lr-fcols">
              {FOLDER_PALETTE.map((value) => <button aria-label={t(`admin.assessmentBuilder.folders.colors.${value}`)} aria-pressed={color === value} className={`lr-fcb folder-glyph--${value}`} key={value} onClick={() => setColor(value)} type="button" />)}
            </div>
          </div>
          <div className="lr-fprev"><FolderGlyph color={color} /><b>{name.trim() || t('learn.lm.folderPreview')}</b></div>
        </>}
        {note && <p className="lr-msg">{note}</p>}
        {problem && <p className="learner-quiz__submit-error" role="alert">{problem}</p>}
      </form>
    </WindowFrame>
  );
}
