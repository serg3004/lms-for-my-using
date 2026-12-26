import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { apiRequest, type UserRole } from './apiClient.js';
import { listSpaces } from './api/accounts.js';
import { openViewAs } from './api/viewAsApi.js';
import { getActiveRole, getAvailableRoles, ROLE_HOME } from './accountSwitcher.js';
import { LineIcon, type LineIconName } from './lineIcons.js';
import { useOptionalSession } from './session.js';
import { Avatar, Button } from './ui.js';
import { WindowFrame } from './windowFrame.js';

type Person = { id: string; email: string; firstName: string; lastName: string | null; roles: UserRole[] };
type Row = { id: string; email: string; firstName: string; lastName: string | null; memberships?: Array<{ role: UserRole }> };

/** Icon and colour of a way to enter, as in the reference. */
const ROLE_LOOK: Record<UserRole, [LineIconName, string]> = { admin: ['shield', '#4f46e5'], manager: ['chart', '#0369a1'], instructor: ['book', '#6d28d9'], mentor: ['users', '#d97706'], learner: ['cap', '#067647'] };

type WayProps = { look: [LineIconName, string]; name: string; text: string; active: boolean; main?: boolean; onEnter: () => void };

/** One card of the right side: where one can enter, with «Сейчас», «Главная» or «Войти». */
function Way({ look, name, text, active, main, onEnter }: WayProps) {
  const { t } = useTranslation();
  return (
    <button aria-current={active || undefined} className="acct-role" onClick={active ? undefined : onEnter} type="button">
      <span className="acct-role__icon" style={{ background: `${look[1]}1a`, color: look[1] }}><LineIcon name={look[0]} /></span>
      <span className="acct-role__text"><b>{name}</b><small>{text}</small></span>
      {active ? <span className="acct-chip">{t('account.now')}</span> : main ? <span className="acct-chip acct-chip--info">{t('account.main')}</span> : <span className="acct-enter">{t('account.enter')}</span>}
    </button>
  );
}

function Footer({ onClose, onLogout, settingsHref }: { onClose: () => void; onLogout: () => void; settingsHref: string }) {
  const { t } = useTranslation();
  return <>
    <a className="acct-link" href={settingsHref}>{t('account.settings')}</a>
    <button className="acct-link" onClick={onLogout} type="button">{t('account.logout')}</button>
    <span className="acct-dlg__gap" />
    <Button onClick={onClose} variant="secondary">{t('account.close')}</Button>
  </>;
}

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
  const start = useRef<HTMLParagraphElement>(null);

  useEffect(() => { void listSpaces().then((list) => setOwner(list.isOwner)).catch(() => setOwner(false)); }, []);
  useEffect(() => {
    if (!isAdmin) return;
    let alive = true;
    const timer = setTimeout(() => {
      void apiRequest<{ items: Row[] }>(`/users?page=1&pageSize=40&status=active${query ? `&search=${encodeURIComponent(query)}` : ''}`)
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

  const ownerHere = self && owner;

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
          <div className="acct-dlg__people">
            {isAdmin ? <label className="acct-dlg__search"><LineIcon name="search" size={16} /><input aria-label={t('account.search')} onChange={(event) => setQuery(event.target.value)} placeholder={t('account.search')} type="search" value={query} /></label> : null}
            <ul>
              {list.length ? list.map((person) => (
                <li key={person.id}>
                  <button aria-pressed={person.id === shown.id} className="acct-person" onClick={() => setPicked(person.id)} type="button">
                    <Avatar decorative firstName={person.firstName} lastName={person.lastName ?? undefined} size="md" />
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
            <Way active={active === 'learner'} look={ROLE_LOOK.learner} name={t('account.portalName')} onEnter={() => go(ROLE_HOME.learner)} text={t('account.portalText')} />
            {ownerHere ? (
              <>
                <h3>{t('account.ownerTitle')}</h3>
                <Way active={active === 'admin'} look={['key', '#b54708']} name={t('account.ownerTitle')} onEnter={() => go(ROLE_HOME.admin)} text={t('account.ownerText')} />
              </>
            ) : null}
            <h3>{t('account.rolesTitle')}</h3>
            {roles.length ? roles.map((role, index) => <Way active={active === role && !(ownerHere && role === 'admin')} key={role} look={ROLE_LOOK[role]} main={index === 0} name={t(`admin.roles.options.${role}`)} onEnter={() => go(ROLE_HOME[role])} text={t(`account.roleText.${role}`)} />) : <p className="acct-dlg__empty">{t('account.noRoles')}</p>}
            <p className="acct-dlg__note">{t('account.rolesNote')}{self ? null : ` ${t('account.viewOnly')}`}</p>
            {message ? <p className="acct-dlg__note" role="alert">{message}</p> : null}
          </section>
        </div>
    </WindowFrame>
  );
}
