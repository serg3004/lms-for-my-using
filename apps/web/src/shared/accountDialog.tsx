import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { apiRequest, type UserRole } from './apiClient.js';
import { listSpaces } from './api/accounts.js';
import { openViewAs } from './api/viewAsApi.js';
import { getActiveRole, getAvailableRoles, ROLE_HOME } from './accountSwitcher.js';
import { LineIcon, type LineIconName } from './lineIcons.js';
import { useOptionalSession } from './session.js';
import { Avatar, Button, Dialog } from './ui.js';

type Person = { id: string; email: string; firstName: string; lastName: string | null; roles: UserRole[] };
type Row = { id: string; email: string; firstName: string; lastName: string | null; memberships?: Array<{ role: UserRole }> };

const ROLE_ICON: Record<UserRole, LineIconName> = { admin: 'shield', instructor: 'book', mentor: 'clipboard', manager: 'users', learner: 'award' };
const full = (person: Person) => [person.lastName, person.firstName].filter(Boolean).join(' ') || person.email;

/**
 * The «Switch account» window of the reference: people on the left, and on the right how to enter — the user portal,
 * the account owner and every assigned role. Entering somebody else opens the read-only view (stage 27.7), never their session.
 */
export function AccountDialog({ onClose, onLogout, settingsHref }: { onClose: () => void; onLogout: () => void; settingsHref: string }) {
  const { t } = useTranslation();
  const currentUser = useOptionalSession()?.currentUser ?? null;
  const [query, setQuery] = useState('');
  const [people, setPeople] = useState<Person[]>([]);
  const [owner, setOwner] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const isAdmin = currentUser?.roles.includes('admin') ?? false;

  useEffect(() => { void listSpaces().then((list) => setOwner(list.isOwner)).catch(() => setOwner(false)); }, []);
  useEffect(() => {
    if (!isAdmin) return;
    let alive = true;
    const timer = setTimeout(() => {
      void apiRequest<{ items: Row[] }>(`/users?page=1&pageSize=40&order=oldest${query ? `&search=${encodeURIComponent(query)}` : ''}`)
        .then((page) => { if (alive) setPeople(page.items.map((row) => ({ id: row.id, email: row.email, firstName: row.firstName, lastName: row.lastName, roles: (row.memberships ?? []).map((member) => member.role) }))); })
        .catch(() => { if (alive) setPeople([]); });
    }, query ? 250 : 0);
    return () => { alive = false; clearTimeout(timer); };
  }, [isAdmin, query]);

  const me = useMemo<Person | null>(() => currentUser ? { id: currentUser.id, email: currentUser.email, firstName: currentUser.firstName, lastName: currentUser.lastName ?? null, roles: currentUser.roles } : null, [currentUser]);
  const list = useMemo(() => {
    if (!me) return [];
    const others = people.filter((person) => person.id !== me.id);
    const mine = !query || full(me).toLowerCase().includes(query.toLowerCase()) || me.email.toLowerCase().includes(query.toLowerCase());
    return mine ? [me, ...others] : others;
  }, [me, people, query]);
  const shown = list.find((person) => person.id === picked) ?? list[0] ?? me;
  if (!me || !shown) return null;
  const self = shown.id === me.id;
  const roles = getAvailableRoles(shown.roles).filter((role) => role !== 'learner');
  const active = self ? getActiveRole(window.location.pathname) : null;
  const go = (href: string) => {
    if (self) { window.location.assign(href); return; }
    void openViewAs(shown.id).catch(() => setMessage(t('account.failed')));
  };

  return (
    <Dialog className="acct-dlg" labelledBy="acct-title" onClose={onClose} open>
      <header className="acct-dlg__head"><h2 id="acct-title">{t('account.title')}</h2></header>
      <div className="acct-dlg__body">
        <p className="acct-dlg__intro">{t('account.intro')}</p>
        <div className="acct-dlg__cols">
          <div className="acct-dlg__people">
            {isAdmin ? <label className="acct-dlg__search"><LineIcon name="search" size={16} /><input aria-label={t('account.search')} onChange={(event) => setQuery(event.target.value)} placeholder={t('account.search')} type="search" value={query} /></label> : null}
            <ul>
              {list.length ? list.map((person) => (
                <li key={person.id}>
                  <button aria-pressed={person.id === shown.id} className="acct-person" onClick={() => setPicked(person.id)} type="button">
                    <Avatar decorative firstName={person.firstName} lastName={person.lastName ?? undefined} size="sm" />
                    <span className="acct-person__text"><b>{full(person)}</b><small>{person.email}</small></span>
                    {person.id === me.id ? <span className="acct-chip">{t('account.current')}</span> : null}
                  </button>
                </li>
              )) : <li className="acct-dlg__empty">{t('account.empty')}</li>}
            </ul>
          </div>
          <section aria-label={full(shown)} className="acct-dlg__detail">
            <div className="acct-detail-head"><Avatar decorative firstName={shown.firstName} lastName={shown.lastName ?? undefined} size="md" /><div><b>{full(shown)}</b><small>{shown.email}</small></div></div>
            <h3>{t('account.portalTitle')}</h3>
            <div className="acct-role"><span className="icon-tile icon-tile--blue acct-role__icon"><LineIcon name="award" /></span><div><b>{t('account.portalName')}</b><small>{t('account.portalText')}</small></div>{active === 'learner' ? <span className="acct-chip">{t('account.now')}</span> : <button className="acct-link" onClick={() => go(ROLE_HOME.learner)} type="button">{t('account.enter')}</button>}</div>
            {self && owner ? (
              <>
                <h3>{t('account.ownerTitle')}</h3>
                <div className="acct-role acct-role--on"><span className="icon-tile icon-tile--amber acct-role__icon"><LineIcon name="star" /></span><div><b>{t('account.ownerTitle')}</b><small>{t('account.ownerText')}</small></div><span className="acct-chip">{t('account.now')}</span></div>
              </>
            ) : null}
            <h3>{t('account.rolesTitle')}</h3>
            {roles.length ? roles.map((role) => (
              <div className="acct-role" key={role}>
                <span className="icon-tile icon-tile--violet acct-role__icon"><LineIcon name={ROLE_ICON[role]} /></span>
                <div><b>{t(`admin.roles.options.${role}`)}</b><small>{t(`admin.roles.descriptions.${role}`)}</small></div>
                {active === role ? <span className="acct-chip">{t('account.now')}</span> : <button className="acct-link" onClick={() => go(ROLE_HOME[role])} type="button">{t('account.enter')}</button>}
              </div>
            )) : <p className="acct-dlg__empty">{t('account.noRoles')}</p>}
            <p className="acct-dlg__note">{t('account.rolesNote')}{self ? null : ` ${t('account.viewOnly')}`}</p>
            {message ? <p className="acct-dlg__note" role="alert">{message}</p> : null}
          </section>
        </div>
      </div>
      <footer className="acct-dlg__foot">
        <a className="acct-link" href={settingsHref}>{t('account.settings')}</a>
        <button className="acct-link" onClick={onLogout} type="button">{t('account.logout')}</button>
        <Button onClick={onClose} variant="secondary">{t('account.close')}</Button>
      </footer>
    </Dialog>
  );
}
