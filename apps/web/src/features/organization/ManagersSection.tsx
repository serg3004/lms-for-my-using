import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  closeDepartmentManager,
  createDepartmentManager,
  getEffectiveDepartmentManagers,
  updateDepartmentManagerModes,
  type DepartmentManagerType,
  type EffectiveDepartmentManager,
} from '../../shared/api/department-managers.js';
import type { DepartmentManagerMode } from '../../shared/api/departments.js';
import { Button } from '../../shared/ui.js';
import { useAsyncData } from '../../shared/useAsyncData.js';
import { formatManagerUserName, managersOfType, sortManagersForDisplay } from './managers.js';
import { personName } from './model.js';
import { useOrg } from './orgContext.js';

const TYPES: DepartmentManagerType[] = ['DIRECT', 'FUNCTIONAL'];
const MODES: DepartmentManagerMode[] = ['LOCAL', 'INHERIT', 'MERGE'];

function ManagersOfType({ departmentId, type, managers, onChanged }: { departmentId: string; type: DepartmentManagerType; managers: EffectiveDepartmentManager[]; onChanged: () => void }) {
  const { t } = useTranslation();
  const { index, organizationId, act, select } = useOrg();
  const [userId, setUserId] = useState('');
  const [primary, setPrimary] = useState(false);
  const rows = sortManagersForDisplay(managersOfType(managers, type));
  const local = new Set(rows.filter((row) => row.source === 'LOCAL').map((row) => row.userId));
  const typeTitle = t(`org.more.${type}`);

  async function add() {
    if (await act(() => createDepartmentManager({ organizationId, departmentId, userId, type, isPrimary: primary }))) {
      setUserId('');
      setPrimary(false);
      onChanged();
    }
  }

  return (
    <section aria-label={typeTitle}>
      <h3 className="og-sec">{typeTitle}</h3>
      <ul className="og-people">
        {rows.length === 0 ? <li className="og-muted">{t('org.more.noManagers')}</li> : rows.map((manager) => (
          <li key={manager.id}>
            <div>
              <b>{manager.user ? formatManagerUserName(manager.user) : '—'}</b>
              {manager.isPrimary ? <> <span className="hd-badge">{t('org.more.primary')}</span></> : null}
              {manager.source === 'INHERITED' ? (
                <small><button className="og-link" onClick={() => select(manager.sourceDepartmentId)} type="button">{t('org.more.inherited', { name: index.byId.get(manager.sourceDepartmentId)?.name ?? '—' })}</button></small>
              ) : null}
            </div>
            {manager.source === 'LOCAL' ? (
              <Button onClick={() => { void act(() => closeDepartmentManager(manager.id)).then(onChanged); }} size="sm" type="button" variant="secondary">{t('org.more.close')}</Button>
            ) : null}
          </li>
        ))}
      </ul>
      <div className="og-actions">
        <label className="og-field" style={{ flex: '1 1 200px' }}>{t('org.more.person', { type: typeTitle })}
          <select onChange={(event) => setUserId(event.target.value)} value={userId}>
            <option value="">{t('org.more.choose')}</option>
            {index.people.filter((person) => person.status === 'active' && !local.has(person.id)).map((person) => <option key={person.id} value={person.id}>{personName(person)}</option>)}
          </select>
        </label>
        <label className="og-check"><input checked={primary} onChange={(event) => setPrimary(event.target.checked)} type="checkbox" />{t('org.more.primary')}</label>
        <Button disabled={!userId} onClick={() => { void add(); }} size="sm" type="button">{t('org.more.add')}</Button>
      </div>
    </section>
  );
}

/** Additional and functional heads of a department, and how they pass to nested departments. */
export function ManagersSection({ departmentId }: { departmentId: string }) {
  const { t } = useTranslation();
  const { act } = useOrg();
  const loaded = useAsyncData((signal) => { void signal; return getEffectiveDepartmentManagers(departmentId); }, [departmentId], {
    unauthenticated: t('admin.sessionExpired', 'Your session expired. Sign in again.'),
    error: t('org.more.loadError'),
  });
  const [modes, setModes] = useState<Partial<Record<DepartmentManagerType, DepartmentManagerMode>>>({});
  if (loaded.state.status === 'loading') return <p className="og-muted" role="status">{t('org.loading')}</p>;
  if (loaded.state.status !== 'loaded') return <p className="og-muted" role="alert">{loaded.state.message}</p>;
  const managers = loaded.state.data;
  const changed = () => { void loaded.refresh(); };

  return (
    <>
      <p className="og-muted">{t('org.more.headsHint')}</p>
      {TYPES.map((type) => <ManagersOfType departmentId={departmentId} key={type} managers={managers} onChanged={changed} type={type} />)}
      <h3 className="og-sec">{t('org.more.modes')}</h3>
      <div className="og-actions">
        {TYPES.map((type) => (
          <label className="og-field" key={type}>{t(`org.more.${type}`)}
            <select
              onChange={(event) => {
                const mode = event.target.value as DepartmentManagerMode;
                setModes((current) => ({ ...current, [type]: mode }));
              }}
              value={modes[type] ?? ''}
            >
              <option value="">{t('org.more.keep')}</option>
              {MODES.map((mode) => <option key={mode} value={mode}>{t(`org.more.mode${mode}`)}</option>)}
            </select>
          </label>
        ))}
        <Button
          disabled={!modes.DIRECT && !modes.FUNCTIONAL}
          onClick={() => {
            void act(() => updateDepartmentManagerModes(departmentId, {
              ...(modes.DIRECT ? { directManagerMode: modes.DIRECT } : {}),
              ...(modes.FUNCTIONAL ? { functionalManagerMode: modes.FUNCTIONAL } : {}),
            }), t('org.card.saved')).then(() => { setModes({}); changed(); });
          }}
          size="sm"
          type="button"
        >
          {t('org.more.saveModes')}
        </Button>
      </div>
    </>
  );
}
