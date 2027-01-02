import { useTranslation } from 'react-i18next';

import type { UserRole } from '../apiClient.js';
import { getActiveRole, getAvailableRoles, ROLE_HOME } from '../accountSwitcher.js';
import { LineIcon, type LineIconName } from '../lineIcons.js';
import { Avatar } from '../ui.js';
import { full, type Person } from './useAccountPeople.js';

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

type Props = { person: Person; self: boolean; owner: boolean; message: string; onEnter: (href: string) => void };

/** The right side: where the chosen person is let in. */
export function EnterWays({ person: shown, self, owner, message, onEnter }: Props) {
  const { t } = useTranslation();
  const roles = getAvailableRoles(shown.roles).filter((role) => role !== 'learner');
  const active = self ? getActiveRole(window.location.pathname) : null;
  const ownerHere = self && owner;
  return (
    <section aria-label={full(shown)} className="acct-dlg__detail">
      <div className="acct-detail-head"><Avatar decorative firstName={shown.firstName} lastName={shown.lastName ?? undefined} size="md" /><div><b>{full(shown)}</b><small>{shown.email}</small></div></div>
      <h3>{t('account.portalTitle')}</h3>
      <Way active={active === 'learner'} look={ROLE_LOOK.learner} name={t('account.portalName')} onEnter={() => onEnter(ROLE_HOME.learner)} text={t('account.portalText')} />
      {ownerHere ? (
        <>
          <h3>{t('account.ownerTitle')}</h3>
          <Way active={active === 'admin'} look={['key', '#b54708']} name={t('account.ownerTitle')} onEnter={() => onEnter(ROLE_HOME.admin)} text={t('account.ownerText')} />
        </>
      ) : null}
      <h3>{t('account.rolesTitle')}</h3>
      {roles.length ? roles.map((role, index) => <Way active={active === role && !(ownerHere && role === 'admin')} key={role} look={ROLE_LOOK[role]} main={index === 0} name={t(`admin.roles.options.${role}`)} onEnter={() => onEnter(ROLE_HOME[role])} text={t(`account.roleText.${role}`)} />) : <p className="acct-dlg__empty">{t('account.noRoles')}</p>}
      <p className="acct-dlg__note">{t('account.rolesNote')}{self ? null : ` ${t('account.viewOnly')}`}</p>
      {message ? <p className="acct-dlg__note" role="alert">{message}</p> : null}
    </section>
  );
}
