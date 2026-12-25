import { useTranslation } from 'react-i18next';

import type { PersonOption } from './usePeopleChoice.js';

/** The select of a person in the header of the people pages. */
export function PersonSelect({ people, value, onChange }: { people: PersonOption[]; value: string | null; onChange: (id: string) => void }) {
  const { t } = useTranslation();
  return (
    <select aria-label={t('people.person.label')} className="lib-select" onChange={(event) => onChange(event.target.value)} value={value ?? ''}>
      {people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
    </select>
  );
}
