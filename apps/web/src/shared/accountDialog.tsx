import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { EnterWays } from './account/EnterWays.js';
import { PeopleList } from './account/PeopleList.js';
import { useAccountPeople } from './account/useAccountPeople.js';
import { openViewAs } from './api/viewAsApi.js';
import { useOptionalSession } from './session.js';
import { Button } from './ui.js';
import { WindowFrame } from './windowFrame.js';

function Footer({ onClose, onLogout, settingsHref }: { onClose: () => void; onLogout: () => void; settingsHref: string }) {
  const { t } = useTranslation();
  return <>
    <a className="acct-link" href={settingsHref}>{t('account.settings')}</a>
    <button className="acct-link" onClick={onLogout} type="button">{t('account.logout')}</button>
    <span className="acct-dlg__gap" />
    <Button onClick={onClose} variant="secondary">{t('account.close')}</Button>
  </>;
}

/**
 * The «Switch account» window of the reference: people on the left, and on the right how to enter — the user portal,
 * the account owner and every assigned role. Entering somebody else opens the read-only view (stage 27.7), never their session.
 */
export function AccountDialog({ onClose, onLogout, settingsHref }: { onClose: () => void; onLogout: () => void; settingsHref: string }) {
  const { t } = useTranslation();
  const currentUser = useOptionalSession()?.currentUser ?? null;
  const [picked, setPicked] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const { query, setQuery, isAdmin, owner, me, list } = useAccountPeople(currentUser);
  const start = useRef<HTMLParagraphElement>(null);

  const shown = list.find((person) => person.id === picked) ?? list[0] ?? me;
  if (!me || !shown) return null;
  const self = shown.id === me.id;
  const go = (href: string) => {
    if (self) { window.location.assign(href); return; }
    void openViewAs(shown.id).catch(() => setMessage(t('account.failed')));
  };

  return (
    <WindowFrame
      className="acct-dlg"
      footer={<Footer onClose={onClose} onLogout={onLogout} settingsHref={settingsHref} />}
      initialFocusRef={start}
      onClose={onClose}
      open
      title={t('account.title')}
      wide
    >
        <p className="lr-msg" ref={start} tabIndex={-1}>{t('account.intro')}</p>
        <div className="acct-dlg__cols">
          <PeopleList isAdmin={isAdmin} list={list} meId={me.id} onPick={setPicked} onQuery={setQuery} pickedId={shown.id} query={query} />
          <EnterWays message={message} onEnter={go} owner={owner} person={shown} self={self} />
        </div>
    </WindowFrame>
  );
}
