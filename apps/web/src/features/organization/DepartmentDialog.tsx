import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { createDepartment } from '../../shared/api/departments.js';
import { setDepartmentHead } from '../../shared/api/organizationWorkspace.js';
import { Button } from '../../shared/ui.js';
import { WindowFrame } from '../../shared/windowFrame.js';
import { ManagerRoleWarning } from './ManagerRoleWarning.js';
import { departmentOptions, personName } from './model.js';
import { useOrg } from './orgContext.js';

/** «Новое подразделение»: the name, the department above and the head. */
export function DepartmentDialog({ parentId, onClose }: { parentId: string | null; onClose: () => void }) {
  const { t } = useTranslation();
  const { index, organizationId, act, select } = useOrg();
  const [name, setName] = useState('');
  const [parent, setParent] = useState(parentId ?? '');
  const [head, setHead] = useState('');

  async function create(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    let created: string | null = null;
    const done = await act(async () => {
      const department = await createDepartment({ organizationId, name: name.trim(), ...(parent ? { parentId: parent } : {}) });
      created = department.id;
      if (head) await setDepartmentHead(department.id, head);
    }, t('org.dialog.created'));
    if (done && created) select(created);
    if (created) onClose();
  }

  return (
    <WindowFrame
      footer={<>
        <Button onClick={onClose} type="button" variant="secondary">{t('common.cancel', 'Cancel')}</Button>
        <Button form="org-new-department" type="submit">{t('org.dialog.create')}</Button>
      </>}
      onClose={onClose}
      open
      title={parentId ? t('org.dialog.newNested') : t('org.dialog.new')}
    >
      <form className="og-body" id="org-new-department" onSubmit={(event) => { void create(event); }} style={{ padding: '0 0 14px' }}>
        <label className="og-field">{t('org.card.name')}<input maxLength={160} onChange={(event) => setName(event.target.value)} placeholder={t('org.dialog.namePlaceholder')} required value={name} /></label>
        <label className="og-field">{t('org.dialog.parent')}
          <select onChange={(event) => setParent(event.target.value)} value={parent}>
            <option value="">{t('org.card.topLevel')}</option>
            {departmentOptions(index).map((option) => <option key={option.id} value={option.id}>{option.path}</option>)}
          </select>
        </label>
        <label className="og-field">{t('org.card.head')}
          <select onChange={(event) => setHead(event.target.value)} value={head}>
            <option value="">{t('org.dialog.headLater')}</option>
            {index.people.filter((person) => person.status === 'active').map((person) => <option key={person.id} value={person.id}>{personName(person)}</option>)}
          </select>
        </label>
        <ManagerRoleWarning userId={head} />
      </form>
    </WindowFrame>
  );
}
