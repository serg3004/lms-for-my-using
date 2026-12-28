import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { usePageActions } from '../../shared/shell/pageActions.js';
import { Dialog, Tabs } from '../../shared/ui.js';
import { emojiGroups, fieldPlace, insertText, type FieldPlace } from './emoji.js';

/** «Emoji»: puts the chosen sign where the cursor stood, or copies it when no text field was used yet. */
export function EmojiButton() {
  const { t } = useTranslation();
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const [group, setGroup] = useState(emojiGroups[0]!.key);
  const [note, setNote] = useState('');
  const place = useRef<FieldPlace | null>(null);
  usePageActions([{ key: 'emoji', label: t('studio.emoji.open'), run: () => setOpen(true) }]);

  useEffect(() => {
    const remember = (event: FocusEvent) => { place.current = fieldPlace(event.target) ?? place.current; };
    document.addEventListener('focusout', remember);
    return () => document.removeEventListener('focusout', remember);
  }, []);

  function choose(sign: string) {
    setOpen(false);
    // After the window has given the focus back, so that the field is the one that keeps it.
    window.setTimeout(() => {
      if (place.current?.field.isConnected) { insertText(place.current, sign); setNote(''); return; }
      void navigator.clipboard?.writeText(sign).then(() => setNote(t('studio.emoji.copied', { sign })), () => setNote(t('studio.emoji.noField')));
      if (!navigator.clipboard) setNote(t('studio.emoji.noField'));
    });
  }

  return <>
    <button className="admin-btn admin-btn--secondary" type="button" aria-haspopup="dialog" onClick={() => setOpen(true)}>{t('studio.emoji.open')}</button>
    {note && <span role="status" className="studio-note">{note}</span>}
    {open && <Dialog className="studio-emoji" labelledBy={titleId} onClose={() => setOpen(false)} open>
      <h2 id={titleId}>{t('studio.emoji.title')}</h2>
      <Tabs label={t('studio.emoji.title')} idPrefix="studio-emoji" value={group} onChange={setGroup} tabs={emojiGroups.map((item) => ({ key: item.key, label: t(`studio.emoji.${item.key}`) }))} />
      <div className="studio-emoji-grid" id="studio-emoji-panel" role="tabpanel" aria-labelledby={`studio-emoji-tab-${group}`}>{emojiGroups.find((item) => item.key === group)!.signs.map((sign) => <button key={sign} type="button" onClick={() => choose(sign)}>{sign}</button>)}</div>
      <button className="admin-btn admin-btn--secondary" type="button" onClick={() => setOpen(false)}>{t('longread.close')}</button>
    </Dialog>}
  </>;
}
