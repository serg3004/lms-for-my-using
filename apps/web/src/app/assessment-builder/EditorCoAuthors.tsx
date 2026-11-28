import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { searchAssessmentFolderShareCandidates } from '../../shared/api/assessmentFolders.js';
import { apiRequest } from '../../shared/apiClient.js';

type Person = { id: string; name: string };

/**
 * PR 542: the author (and the administrator) name the instructors who may edit this test besides them.
 * The server answers 403 to everyone else, and then nothing is shown.
 */
export function EditorCoAuthors({ assessmentId }: { assessmentId: string }) {
  const { t } = useTranslation();
  const root = `/assessments/${assessmentId}/co-authors`;
  const [users, setUsers] = useState<Person[] | null>(null);
  const [term, setTerm] = useState('');
  const [found, setFound] = useState<Person[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    void apiRequest<{ users: Person[] }>(root).then((value) => { if (active && Array.isArray(value?.users)) setUsers(value.users); }, () => undefined);
    return () => { active = false; };
  }, [root]);

  useEffect(() => {
    if (term.trim().length < 2) { setFound([]); return; }
    let active = true;
    const timer = setTimeout(() => {
      void searchAssessmentFolderShareCandidates(term.trim()).then((list) => { if (active) setFound(list); }).catch(() => { if (active) setFound([]); });
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [term]);

  if (!users) return null;
  async function save() {
    if (!users) return;
    setBusy(true);
    try {
      const saved = await apiRequest<{ users: Person[] }>(root, { method: 'PUT', body: JSON.stringify({ userIds: users.map(({ id }) => id) }) });
      setUsers(saved.users);
      setMessage(t('admin.assessmentBuilder.coEditing.saved'));
    } catch {
      setMessage(t('admin.assessmentBuilder.coEditing.error'));
    } finally {
      setBusy(false);
    }
  }

  return <fieldset className="admin-form" disabled={busy}>
    <legend>{t('admin.assessmentBuilder.coEditing.title')}</legend>
    <p className="admin-form__hint">{t('admin.assessmentBuilder.coEditing.hint')}</p>
    <label className="admin-field">{t('admin.assessmentBuilder.coEditing.find')}
      <input type="search" value={term} onChange={(event) => setTerm(event.target.value)} />
    </label>
    {found.filter((person) => !users.some(({ id }) => id === person.id)).map((person) =>
      <button key={person.id} type="button" className="admin-btn" style={{ minHeight: 44 }} onClick={() => { setUsers([...users, person]); setTerm(''); }}>+ {person.name}</button>)}
    <ul>{users.map((person) => <li key={person.id}>{person.name}{' '}
      <button type="button" className="admin-btn" style={{ minHeight: 44, minWidth: 44 }} aria-label={t('admin.assessmentBuilder.coEditing.remove', { name: person.name })}
        onClick={() => setUsers(users.filter(({ id }) => id !== person.id))}>×</button></li>)}</ul>
    <button type="button" className="admin-btn" style={{ minHeight: 44 }} onClick={() => void save()}>{t('admin.assessmentBuilder.coEditing.save')}</button>
    {message && <p role="status">{message}</p>}
  </fieldset>;
}
