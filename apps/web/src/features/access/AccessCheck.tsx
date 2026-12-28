import { RIGHT_KEYS, type RightKey } from '@lms/shared/role-rights';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { apiRequest } from '../../shared/apiClient.js';
import { getUserRights } from '../../shared/api/roleRights.js';
import type { PaginatedResponse } from '../../shared/api/types.js';
import { LineIcon } from '../../shared/lineIcons.js';
import type { Draft } from './matrix.js';

type Person = { id: string; firstName: string; lastName: string; email: string; status: string };

const fullName = (person: Person) => `${person.lastName} ${person.firstName}`.trim() || person.email;

/** «Проверить доступ человека»: what the chosen employee can do with the ticks as they stand on the screen. */
export function AccessCheck({ draft }: { draft: Draft }) {
  const { t } = useTranslation();
  const [people, setPeople] = useState<Person[]>([]);
  const [chosen, setChosen] = useState('');
  const [access, setAccess] = useState<{ userId: string; roles: string[] } | null>(null);

  useEffect(() => {
    apiRequest<PaginatedResponse<Person>>('/users?pageSize=200&status=active')
      .then((users) => { setPeople(users.items); setChosen((current) => current || users.items[1]?.id || users.items[0]?.id || ''); })
      .catch(() => setPeople([]));
  }, []);
  useEffect(() => {
    if (!chosen) return;
    getUserRights(chosen).then((found) => setAccess({ userId: chosen, roles: found.roles })).catch(() => setAccess(null));
  }, [chosen]);

  const roles = access?.userId === chosen ? access.roles : [];
  const has = (right: RightKey) => roles.includes('admin') || roles.some((role) => draft[role]?.has(right));

  return (
    <section aria-labelledby="ac-check-title" className="hd-card">
      <div className="ac-head">
        <h2 id="ac-check-title">{t('access.matrix.checkTitle')}</h2>
        <small>{t('access.matrix.checkText')}</small>
      </div>
      <div className="ac-body">
        <select aria-label={t('access.matrix.person')} className="ac-check__person" onChange={(event) => setChosen(event.target.value)} value={chosen}>
          {people.length === 0 ? <option value="">{t('access.matrix.personNone')}</option> : null}
          {people.map((person) => <option key={person.id} value={person.id}>{fullName(person)}</option>)}
        </select>
        <ul aria-busy={chosen !== '' && access?.userId !== chosen} className="ac-chips">
          {RIGHT_KEYS.map((right) => (
            <li className={has(right) ? 'ac-chip ac-chip--ok' : 'ac-chip'} key={right}>
              <LineIcon name={has(right) ? 'check' : 'x'} size={14} />
              {t(`access.right.${right}`)}
              <span className="rp-sr"> — {t(has(right) ? 'access.matrix.allowed' : 'access.matrix.denied')}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
