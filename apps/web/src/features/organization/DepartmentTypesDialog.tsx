import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { archiveDepartmentType, createDepartmentType, restoreDepartmentType, type DepartmentType } from '../../shared/api/departments.js';
import { Button } from '../../shared/ui.js';
import { WindowFrame } from '../../shared/windowFrame.js';
import { useOrg } from './orgContext.js';

/** The list of department types: add, archive, restore. */
export function DepartmentTypesDialog({ types, onChanged, onClose }: { types: DepartmentType[]; onChanged: () => void; onClose: () => void }) {
  const { t } = useTranslation();
  const { organizationId, act } = useOrg();
  const [code, setCode] = useState('');
  const [name, setName] = useState('');

  async function add(event: FormEvent) {
    event.preventDefault();
    if (!code.trim() || !name.trim()) return;
    if (await act(() => createDepartmentType({ organizationId, code: code.trim(), name: name.trim() }))) {
      setCode('');
      setName('');
      onChanged();
    }
  }

  return (
    <WindowFrame onClose={onClose} open title={t('org.types.title')}>
      <ul className="og-people">
        {types.length === 0 ? <li className="og-muted">{t('org.types.empty')}</li> : types.map((type) => (
          <li key={type.id}>
            <div><b>{type.name}</b> <small>{type.code}</small></div>
            {type.isActive ? null : <span className="hd-badge">{t('org.types.archived')}</span>}
            <Button
              onClick={() => { void act(() => (type.isActive ? archiveDepartmentType(type.id) : restoreDepartmentType(type.id))).then(onChanged); }}
              size="sm"
              type="button"
              variant="secondary"
            >
              {type.isActive ? t('org.types.archive') : t('org.types.restore')}
            </Button>
          </li>
        ))}
      </ul>
      <form className="og-actions" onSubmit={(event) => { void add(event); }}>
        <input aria-label={t('org.types.code')} className="og-in" maxLength={60} onChange={(event) => setCode(event.target.value)} placeholder={t('org.types.code')} style={{ flex: '1 1 140px', width: 'auto' }} value={code} />
        <input aria-label={t('org.types.name')} className="og-in" maxLength={160} onChange={(event) => setName(event.target.value)} placeholder={t('org.types.name')} style={{ flex: '1 1 180px', width: 'auto' }} value={name} />
        <Button type="submit">{t('org.types.add')}</Button>
      </form>
    </WindowFrame>
  );
}
