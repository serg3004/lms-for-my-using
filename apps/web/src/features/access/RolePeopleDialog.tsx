import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ApiClientError, apiRequest } from '../../shared/apiClient.js';
import { assignCustomRole, listRoleAssignments, revokeCustomRole } from '../../shared/api/customRoles.js';
import { createMembership } from '../../shared/api/memberships.js';
import type { RoleColumn } from '../../shared/api/roleRights.js';
import type { PaginatedResponse } from '../../shared/api/types.js';
import { formatDate } from '../../shared/formatDate.js';
import { useSession } from '../../shared/session.js';
import { Button } from '../../shared/ui.js';
import { WindowFrame } from '../../shared/windowFrame.js';
import { roleName } from './model.js';

type Person = { id: string; firstName: string; lastName: string; email: string };
/** `ref` is what removes the role: the membership for a built-in role, the person for a custom one. */
type Holder = { userId: string; since: string; ref: string };
type Membership = { id: string; userId: string; role: string; createdAt: string };

const fullName = (person: Person) => `${person.lastName} ${person.firstName}`.trim() || person.email;

async function loadHolders(role: RoleColumn): Promise<Holder[]> {
  if (!role.system) return (await listRoleAssignments(role.key)).map((item) => ({ userId: item.userId, since: item.assignedAt, ref: item.userId }));
  const memberships = await apiRequest<Membership[]>('/memberships');
  return memberships.filter((item) => item.role === role.key).map((item) => ({ userId: item.userId, since: item.createdAt, ref: item.id }));
}

function HolderList({ holders, nameOf, busy, onRemove }: { holders: Holder[]; nameOf: (userId: string) => string; busy: boolean; onRemove: (holder: Holder) => void }) {
  const { t, i18n } = useTranslation();
  if (holders.length === 0) return null;
  return (
    <ul className="ac-people">
      {holders.map((holder) => (
        <li key={holder.ref}>
          <span><b>{nameOf(holder.userId)}</b><small>{formatDate(holder.since, i18n.resolvedLanguage ?? i18n.language)}</small></span>
          <button aria-label={t('access.cards.who.removeOf', { name: nameOf(holder.userId) })} className="admin-btn admin-btn--sm admin-btn--secondary" disabled={busy} onClick={() => onRemove(holder)} type="button">{t('access.cards.who.remove')}</button>
        </li>
      ))}
    </ul>
  );
}

/** «Люди»: who holds the role, with adding and removing. The change counts from the person's next request. */
export function RolePeopleDialog({ role, onClose, onChanged }: { role: RoleColumn; onClose: () => void; onChanged: () => void }) {
  const { t } = useTranslation();
  const { currentUser } = useSession();
  const [people, setPeople] = useState<Person[] | null>(null);
  const [holders, setHolders] = useState<Holder[]>([]);
  const [chosen, setChosen] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const [users, found] = await Promise.all([apiRequest<PaginatedResponse<Person>>('/users?pageSize=200'), loadHolders(role)]);
    setPeople(users.items);
    setHolders(found);
  }, [role]);
  useEffect(() => { load().catch(() => setError(t('access.matrix.loadError'))); }, [load, t]);

  async function run(action: () => Promise<unknown>) {
    setBusy(true); setError('');
    try {
      await action();
      await load();
      setChosen('');
      onChanged();
    } catch (failure) {
      setError(t(failure instanceof ApiClientError && failure.status === 409 && role.system ? 'access.cards.who.blocked' : 'access.cards.who.failed'));
    } finally { setBusy(false); }
  }

  const add = () => run(() => (role.system
    ? createMembership({ organizationId: currentUser!.organizationId, userId: chosen, role: role.key as 'manager' })
    : assignCustomRole(role.key, chosen)));
  const remove = (holder: Holder) => run(() => (role.system
    ? apiRequest<void>(`/memberships/${holder.ref}`, { method: 'DELETE' })
    : revokeCustomRole(role.key, holder.userId)));
  const nameOf = (userId: string) => { const person = people?.find((item) => item.id === userId); return person ? fullName(person) : userId; };
  const free = (people ?? []).filter((person) => !holders.some((holder) => holder.userId === person.id));

  return (
    <WindowFrame
      footer={<Button onClick={onClose} type="button" variant="secondary">{t('access.cards.who.close')}</Button>}
      onClose={onClose}
      open
      title={t('access.cards.who.title', { name: roleName(t, role) })}
    >
      <div aria-busy={people === null && !error} className="ac-form">
        {people !== null && holders.length === 0 ? <p className="ac-muted">{t('access.cards.who.empty')}</p> : null}
        <HolderList busy={busy} holders={holders} nameOf={nameOf} onRemove={(holder) => void remove(holder)} />
        <div className="ac-add">
          <select aria-label={t('access.cards.who.pick')} onChange={(event) => setChosen(event.target.value)} value={chosen}>
            <option value="">{t('access.cards.who.pick')}</option>
            {free.map((person) => <option key={person.id} value={person.id}>{`${fullName(person)} · ${person.email}`}</option>)}
          </select>
          <Button disabled={busy || !chosen} onClick={() => void add()} type="button">{t('access.cards.who.add')}</Button>
        </div>
        {error ? <p className="admin-form__error" role="alert">{error}</p> : null}
      </div>
    </WindowFrame>
  );
}
