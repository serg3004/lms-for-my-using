import { useEffect, useMemo, useState } from 'react';

import { apiRequest, type UserRole } from '../apiClient.js';
import { listSpaces } from '../api/accounts.js';
import type { useOptionalSession } from '../session.js';

export type Person = { id: string; email: string; firstName: string; lastName: string | null; roles: UserRole[] };
type Row = { id: string; email: string; firstName: string; lastName: string | null; memberships?: Array<{ role: UserRole }> };
type CurrentUser = NonNullable<ReturnType<typeof useOptionalSession>>['currentUser'] | null;

export const full = (person: Person) => [person.lastName, person.firstName].filter(Boolean).join(' ') || person.email;

/** Whom the window lists: yourself first, then, for an administrator, the active people found by the search. */
export function useAccountPeople(currentUser: CurrentUser) {
  const [query, setQuery] = useState('');
  const [people, setPeople] = useState<Person[]>([]);
  const [owner, setOwner] = useState(false);
  const isAdmin = currentUser?.roles.includes('admin') ?? false;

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

  return { query, setQuery, isAdmin, owner, me, list };
}
