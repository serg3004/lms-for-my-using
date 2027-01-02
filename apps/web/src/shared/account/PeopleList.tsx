import { useTranslation } from 'react-i18next';

import { LineIcon } from '../lineIcons.js';
import { Avatar } from '../ui.js';
import { full, type Person } from './useAccountPeople.js';

type Props = { isAdmin: boolean; list: Person[]; meId: string; pickedId: string; query: string; onPick: (id: string) => void; onQuery: (query: string) => void };

/** The left side: the people, with a search for an administrator. */
export function PeopleList({ isAdmin, list, meId, pickedId, query, onPick, onQuery }: Props) {
  const { t } = useTranslation();
  return (
    <div className="acct-dlg__people">
      {isAdmin ? <label className="acct-dlg__search"><LineIcon name="search" size={16} /><input aria-label={t('account.search')} onChange={(event) => onQuery(event.target.value)} placeholder={t('account.search')} type="search" value={query} /></label> : null}
      <ul>
        {list.length ? list.map((person) => (
          <li key={person.id}>
            <button aria-pressed={person.id === pickedId} className="acct-person" onClick={() => onPick(person.id)} type="button">
              <Avatar decorative firstName={person.firstName} lastName={person.lastName ?? undefined} size="md" />
              <span className="acct-person__text"><b>{full(person)}</b><small>{person.email}</small></span>
              {person.id === meId ? <span className="acct-chip">{t('account.current')}</span> : null}
            </button>
          </li>
        )) : <li className="acct-dlg__empty">{t('account.empty')}</li>}
      </ul>
    </div>
  );
}
