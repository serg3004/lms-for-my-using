import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { searchAssessmentFolderShareCandidates } from '../../shared/api/assessmentFolders.js';
import { apiRequest } from '../../shared/apiClient.js';

type Person = { id: string; name: string };

/**
 * PR 571: the creator of a test (with the administrator) is who may read the report of an attempt. Tests made before the field
 * was filled in have none; the administrator names one here. The server answers 403 to everyone else, and then nothing is shown.
 */
export function EditorCreator({ assessmentId }: { assessmentId: string }) {
  const { t } = useTranslation();
  const root = `/assessments/${assessmentId}/creator`;
  const [creator, setCreator] = useState<Person | null | undefined>(undefined);
  const [term, setTerm] = useState('');
  const [found, setFound] = useState<Person[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    void apiRequest<{ creator: Person | null }>(root).then((value) => { if (active && value && typeof value === 'object' && 'creator' in value) setCreator(value.creator); }, () => undefined);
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

  if (creator === undefined) return null;
  async function save(userId: string | null) {
    setBusy(true);
    try {
      const saved = await apiRequest<{ creator: Person | null }>(root, { method: 'PUT', body: JSON.stringify({ userId }) });
      setCreator(saved.creator);
      setTerm('');
      setMessage(t('admin.assessmentBuilder.creator.saved'));
    } catch {
      setMessage(t('admin.assessmentBuilder.creator.error'));
    } finally {
      setBusy(false);
    }
  }

  return <fieldset className="admin-form" disabled={busy}>
    <legend>{t('admin.assessmentBuilder.creator.title')}</legend>
    <p className="admin-form__hint">{t('admin.assessmentBuilder.creator.hint')}</p>
    <p data-testid="assessment-creator">{creator ? creator.name : t('admin.assessmentBuilder.creator.none')}{' '}
      {creator && <button type="button" className="admin-btn" style={{ minHeight: 44 }} onClick={() => void save(null)}>{t('admin.assessmentBuilder.creator.clear')}</button>}</p>
    <label className="admin-field">{t('admin.assessmentBuilder.creator.find')}
      <input type="search" value={term} onChange={(event) => setTerm(event.target.value)} />
    </label>
    {found.filter((person) => person.id !== creator?.id).map((person) =>
      <button key={person.id} type="button" className="admin-btn" style={{ minHeight: 44 }} onClick={() => void save(person.id)}>{t('admin.assessmentBuilder.creator.set', { name: person.name })}</button>)}
    {message && <p role="status">{message}</p>}
  </fieldset>;
}
