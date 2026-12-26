import { useEffect, useState } from 'react';

import { listUsers } from '../../shared/api/users.js';
import { useUrlParams } from '../../shared/urlState.js';

export type PersonOption = { id: string; organizationId: string; name: string };

/**
 * Stage 28.4: the «person» select at the top right of «Карточка сотрудника» and «Бейдж и QR».
 * The chosen person lives in the address (`?user=`), so a link from the users list opens the right card; without it the first person by name is taken.
 */
export function usePeopleChoice() {
  const [params, patch] = useUrlParams();
  const [people, setPeople] = useState<PersonOption[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    listUsers({ pageSize: 200, status: 'active' })
      .then((result) => { if (active) setPeople(result.items.map((item) => ({ id: item.id, organizationId: item.organizationId, name: [item.lastName, item.firstName].filter(Boolean).join(' ') }))); })
      .catch(() => { if (active) { setPeople([]); setFailed(true); } });
    return () => { active = false; };
  }, []);

  const asked = params.get('user');
  const first = people?.reduce<PersonOption | null>((best, person) => (!best || person.name.localeCompare(best.name, 'ru') < 0 ? person : best), null) ?? null;
  const chosen = people?.find((person) => person.id === asked) ?? first;
  return { people, failed, person: chosen, choose: (id: string) => patch({ user: id }) };
}
