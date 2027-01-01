import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { listDepartments } from '../../shared/api/departments.js';
import { resetLongreadProgress, type LongreadInfo } from '../../shared/api/longreads.js';
import type { UserSummary } from '../../shared/api/types.js';
import { listUsers } from '../../shared/api/users.js';
import { Button } from '../../shared/ui.js';
import { ConfirmDialog } from '../../shared/ConfirmDialog.js';
import type { Department } from '../../shared/api/departments.js';

/** PR 548: "make them read it again" for the chosen place, people and department. The administrator's tool. */
export function ResetProgress({ info }: { info: LongreadInfo }) {
  const { t } = useTranslation();
  const [place, setPlace] = useState(''), [search, setSearch] = useState(''), [people, setPeople] = useState<UserSummary[]>([]);
  const [found, setFound] = useState<UserSummary[]>([]), [departmentId, setDepartmentId] = useState(''), [descendants, setDescendants] = useState(false);
  const [confirm, setConfirm] = useState(false), [busy, setBusy] = useState(false), [message, setMessage] = useState('');
  const [departments, setDepartments] = useState<Department[]>([]);
  useEffect(() => {
    let live = true;
    void listDepartments({ pageSize: 100, status: 'active' }).then((page) => { if (live) setDepartments(page.items); }).catch(() => undefined);
    return () => { live = false; };
  }, []);
  const ready = people.length > 0 || departmentId !== '';

  const find = (value: string) => {
    setSearch(value);
    if (value.trim().length < 2) { setFound([]); return; }
    void listUsers({ search: value.trim(), pageSize: 8, status: 'active' }).then((page) => setFound(page.items)).catch(() => setFound([]));
  };
  const run = () => {
    setBusy(true); setMessage('');
    void resetLongreadProgress(info.id, { courseId: place || null, userIds: people.map((person) => person.id), departmentIds: departmentId ? [departmentId] : [], includeDescendants: descendants })
      .then((result) => { setMessage(t('longread.resetDone', result)); setPeople([]); setDepartmentId(''); })
      .catch(() => setMessage(t('longread.resetError')))
      .finally(() => { setBusy(false); setConfirm(false); });
  };

  return <section className="admin-card lr-panel" aria-labelledby="lr-reset-title">
    <h2 id="lr-reset-title">{t('longread.resetTitle')}</h2>
    <p>{t('longread.resetHint')}</p>
    <label className="admin-field">{t('longread.resetPlace')}
      <select value={place} onChange={(event) => setPlace(event.target.value)}>
        <option value="">{t('longread.resetPlaceOwn')}</option>
        {info.placements.map((item) => <option key={item.id} value={item.courseId}>{item.courseTitle}</option>)}
      </select>
    </label>
    <label className="admin-field">{t('longread.resetFind')}
      <input type="search" value={search} onChange={(event) => find(event.target.value)} />
    </label>
    {found.length > 0 && <ul>{found.filter((person) => !people.some((chosen) => chosen.id === person.id)).map((person) => <li key={person.id}>
      <button type="button" className="ds-button ds-button--secondary ds-button--sm" onClick={() => { setPeople([...people, person]); setFound([]); setSearch(''); }}>{[person.firstName, person.lastName].filter(Boolean).join(' ')} · {person.email}</button>
    </li>)}</ul>}
    {people.length > 0 && <ul aria-label={t('longread.resetChosen')}>{people.map((person) => <li key={person.id}>
      {[person.firstName, person.lastName].filter(Boolean).join(' ')} <button type="button" className="ds-button ds-button--secondary ds-button--sm" onClick={() => setPeople(people.filter((chosen) => chosen.id !== person.id))}>{t('longread.resetRemove')}</button>
    </li>)}</ul>}
    <label className="admin-field">{t('longread.resetDepartment')}
      <select value={departmentId} onChange={(event) => setDepartmentId(event.target.value)}>
        <option value="">{t('longread.resetDepartmentNone')}</option>
        {departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}
      </select>
    </label>
    {departmentId && <label><input type="checkbox" checked={descendants} onChange={(event) => setDescendants(event.target.checked)} /> {t('longread.resetDescendants')}</label>}
    <div className="admin-table-actions"><Button variant="danger" disabled={!ready || busy} onClick={() => setConfirm(true)}>{t('longread.resetAction')}</Button></div>
    {message && <p role="status">{message}</p>}
    <ConfirmDialog open={confirm} danger busy={busy} title={t('longread.resetTitle')} message={<p>{t('longread.resetConfirm')}</p>} confirmLabel={t('longread.resetAction')} cancelLabel={t('longread.resetCancel')} onConfirm={run} onCancel={() => setConfirm(false)} />
  </section>;
}
