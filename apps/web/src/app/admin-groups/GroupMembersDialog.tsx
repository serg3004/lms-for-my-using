import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { apiRequest } from '../../shared/apiClient.js';
import type { UserSummary } from '../../shared/api/types.js';
import { ModalDialog } from '../../shared/listPage.js';
import { formatUserName, usersAvailableToAdd } from './model.js';
import type { Group } from './types.js';
import { useUserSearch, type UserSearchState } from './useUserSearch.js';

type LoadState = { status: 'idle' | 'loading' | 'error'; message?: string };

type SectionProps = {
  title: string;
  emptyLabel: string;
  people: UserSummary[];
  /** `null` hides the "Remove" buttons (the members of an automatic group follow its rule). */
  onRemove: ((userId: string) => void) | null;
  /** The "search, choose, add" row; `null` shows `lockedHint` instead. */
  add: { search: UserSearchState; onSearch: (term: string) => void; selectedId: string; onSelect: (id: string) => void; onAdd: () => void } | null;
  lockedHint?: string;
};

/** One of the two lists of the window (managers, members): the people, the "Remove" buttons and the search-and-add row. */
function MembershipSection({ title, emptyLabel, people, onRemove, add, lockedHint }: SectionProps) {
  const { t } = useTranslation();
  const search = add?.search;
  const candidates = usersAvailableToAdd(search?.results ?? [], people.map((person) => person.id));
  let searchHint: ReactNode = null;
  if (search?.status === 'error') searchHint = <p className="admin-form__hint">{t('admin.groups.searchError', 'Unable to search users.')}</p>;
  else if (search?.term.trim() && search.status === 'idle' && candidates.length === 0) searchHint = <p className="admin-form__hint">{t('admin.groups.noSearchResults', 'No matching users.')}</p>;

  return (
    <section className="admin-membership-section">
      <h3>{title}</h3>
      <ul className="admin-membership-list">
        {people.length === 0 ? (
          <li className="admin-membership-list__empty">{emptyLabel}</li>
        ) : (
          people.map((person) => (
            <li key={person.id}>
              <span>{formatUserName(person)}</span>
              {onRemove ? (
                <button className="admin-btn admin-btn--sm admin-btn--secondary" type="button" onClick={() => onRemove(person.id)}>
                  {t('admin.groups.remove', 'Remove')}
                </button>
              ) : null}
            </li>
          ))
        )}
      </ul>
      {add ? (
        <div className="admin-membership-add">
          <input
            type="search"
            value={add.search.term}
            placeholder={t('admin.groups.searchPlaceholder', 'Search by name or email…')}
            onChange={(e) => { add.onSearch(e.target.value); add.onSelect(''); }}
          />
          <select value={add.selectedId} onChange={(e) => add.onSelect(e.target.value)}>
            <option value="">{t('admin.groups.selectUser', 'Select a user…')}</option>
            {candidates.map((u) => <option value={u.id} key={u.id}>{formatUserName(u)}</option>)}
          </select>
          <button className="admin-btn admin-btn--sm admin-btn--primary" type="button" disabled={!add.selectedId} onClick={add.onAdd}>
            {t('admin.groups.add', 'Add')}
          </button>
        </div>
      ) : <p className="admin-form__hint">{lockedHint}</p>}
      {searchHint}
    </section>
  );
}

type MembersState = ReturnType<typeof useGroupMembers>;

/** The people of one group, loaded when a group is chosen, and the add / remove actions on them. */
function useGroupMembers(group: Group | null, onChanged: () => Promise<void>) {
  const { t } = useTranslation();
  const [members, setMembers] = useState<UserSummary[]>([]);
  const [managers, setManagers] = useState<UserSummary[]>([]);
  const [state, setState] = useState<LoadState>({ status: 'idle' });
  const [memberId, setMemberId] = useState('');
  const [managerId, setManagerId] = useState('');
  const [memberSearch, setMemberSearchTerm] = useUserSearch();
  const [managerSearch, setManagerSearchTerm] = useUserSearch();
  const groupId = group?.id;
  const base = groupId ? `/groups/${encodeURIComponent(groupId)}` : '';

  useEffect(() => {
    if (!groupId) return;
    let cancelled = false;
    setMemberId('');
    setManagerId('');
    setMemberSearchTerm('');
    setManagerSearchTerm('');
    setState({ status: 'loading' });
    Promise.all([apiRequest<UserSummary[]>(`${base}/members`), apiRequest<UserSummary[]>(`${base}/managers`)])
      .then(([loadedMembers, loadedManagers]) => {
        if (cancelled) return;
        setMembers(loadedMembers);
        setManagers(loadedManagers);
        setState({ status: 'idle' });
      })
      .catch(() => { if (!cancelled) setState({ status: 'error', message: t('admin.groups.membersLoadError', 'Unable to load group members.') }); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupId]);

  /** One change (add or remove), then the page list is refreshed; a failure shows the save error in the window. */
  async function change(request: Promise<UserSummary[]>, apply: (people: UserSummary[]) => void, afterwards?: () => void) {
    try {
      apply(await request);
      afterwards?.();
      await onChanged();
    } catch {
      setState({ status: 'error', message: t('admin.groups.saveError', 'Unable to save the group.') });
    }
  }

  const addMember = () => { if (group && memberId) void change(apiRequest<UserSummary[]>(`${base}/members`, { method: 'POST', body: JSON.stringify({ userId: memberId }) }), setMembers, () => { setMemberId(''); setMemberSearchTerm(''); }); };
  const addManager = () => { if (group && managerId) void change(apiRequest<UserSummary[]>(`${base}/managers`, { method: 'POST', body: JSON.stringify({ managerId }) }), setManagers, () => { setManagerId(''); setManagerSearchTerm(''); }); };
  const remove = (kind: 'members' | 'managers') => (userId: string) => {
    if (group) void change(apiRequest<UserSummary[]>(`${base}/${kind}/${encodeURIComponent(userId)}`, { method: 'DELETE' }), kind === 'members' ? setMembers : setManagers);
  };

  return {
    members, managers, state, memberId, setMemberId, managerId, setManagerId, memberSearch, setMemberSearchTerm, managerSearch, setManagerSearchTerm,
    addMember, addManager, remove,
  };
}

function MembersBody({ group, onClose, people }: { group: Group | null; onClose: () => void; people: MembersState }) {
  const { t } = useTranslation();
  return (
    <div className="admin-form">
      {people.state.status === 'error' ? <p className="admin-form__error" role="alert">{people.state.message}</p> : null}

      <MembershipSection title={t('admin.groups.managersTitle', 'Managers')} emptyLabel={t('admin.groups.noManagers', 'No managers assigned.')}
        people={people.managers} onRemove={people.remove('managers')}
        add={{ search: people.managerSearch, onSearch: people.setManagerSearchTerm, selectedId: people.managerId, onSelect: people.setManagerId, onAdd: people.addManager }} />

      <MembershipSection title={t('admin.groups.membersTitle', 'Members')} emptyLabel={t('admin.groups.noMembers', 'No members yet.')}
        people={people.members} onRemove={group?.isDynamic ? null : people.remove('members')}
        lockedHint={t('admin.groupRule.membersFollowRule', 'The members of this group follow its rule. Change the rule to change who is in.')}
        add={group?.isDynamic ? null : { search: people.memberSearch, onSearch: people.setMemberSearchTerm, selectedId: people.memberId, onSelect: people.setMemberId, onAdd: people.addMember }} />

      <div className="admin-form__actions">
        <button className="admin-btn admin-btn--secondary" type="button" onClick={onClose}>{t('admin.groups.close', 'Close')}</button>
      </div>
    </div>
  );
}

/** The "Manage <group>" window: managers and members of one group. */
export function GroupMembersDialog({ group, onClose, onChanged }: { group: Group | null; onClose: () => void; onChanged: () => Promise<void> }) {
  const { t } = useTranslation();
  const people = useGroupMembers(group, onChanged);
  return (
    <ModalDialog open={group !== null} onClose={onClose} closeLabel={t('admin.groups.close', 'Close')}
      title={group ? t('admin.groups.membersDialogTitle', 'Manage {{name}}', { name: group.name }) : ''}>
      <MembersBody group={group} onClose={onClose} people={people} />
    </ModalDialog>
  );
}
