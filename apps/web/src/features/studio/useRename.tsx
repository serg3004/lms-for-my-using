import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '../../shared/ui.js';
import { WindowFrame } from '../../shared/windowFrame.js';
import './studio.css';

type Item = { id: string; title: string };

/** «Переименовать»: one field with the name of a longread, checklist or test. */
function RenameDialog({ current, onSave, onClose }: { current: string; onSave: (title: string) => Promise<unknown>; onClose: () => void }) {
  const { t } = useTranslation();
  const [title, setTitle] = useState(current);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const next = title.trim();
  function submit(event?: FormEvent) {
    event?.preventDefault();
    if (!next || busy) return;
    if (next === current) { onClose(); return; }
    setBusy(true);
    setFailed(false);
    onSave(next).then(onClose, () => { setFailed(true); setBusy(false); });
  }
  return <WindowFrame open onClose={onClose} title={t('studio.rename')} footer={<>
    <Button type="button" variant="secondary" onClick={onClose}>{t('studio.renameCancel')}</Button>
    <Button type="button" disabled={!next || busy} onClick={() => submit()}>{t('studio.renameSave')}</Button>
  </>}>
    <form onSubmit={submit}>
      <label className="studio-rename">{t('studio.renameName')}
        <input maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} />
      </label>
    </form>
    {failed && <p className="admin-form__error" role="alert">{t('studio.renameFailed')}</p>}
  </WindowFrame>;
}

/** The menu item and the window of renaming for a library row. */
export function useRename(save: (id: string, title: string) => Promise<unknown>, onDone: () => unknown) {
  const { t } = useTranslation();
  const [target, setTarget] = useState<Item | null>(null);
  return {
    menuItem: (id: string, title: string) => <button type="button" role="menuitem" onClick={() => setTarget({ id, title })}>{t('studio.rename')}</button>,
    node: target && <RenameDialog key={target.id} current={target.title} onClose={() => setTarget(null)}
      onSave={async (title) => { await save(target.id, title); await onDone(); }} />,
  };
}
