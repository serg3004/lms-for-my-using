import { useTranslation } from 'react-i18next';

import { Tabs } from '../../shared/ui.js';

export type UsersTab = 'users' | 'invitations';

/** Stage 28.4: «Пользователи 48 | Приглашения 6» above the list (reference tabs). */
export function UsersTabs({ value, counts, onChange }: { value: UsersTab; counts: { users: number | null; invitations: number | null }; onChange: (next: UsersTab) => void }) {
  const { t } = useTranslation();
  const tab = (key: UsersTab, label: string, count: number | null) => ({ key, label: <><span>{label}</span>{count !== null ? <span className="admin-org-tabs__count">{count}</span> : null}</> });
  return <Tabs idPrefix="users-tabs" label={t('people.users.tabsLabel')} onChange={(next) => onChange(next as UsersTab)} tabs={[tab('users', t('people.users.tabUsers'), counts.users), tab('invitations', t('people.users.tabInvitations'), counts.invitations)]} value={value} />;
}
