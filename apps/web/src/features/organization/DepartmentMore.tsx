import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import { archiveDepartment, listDepartmentTypes, updateDepartment, type DepartmentType } from '../../shared/api/departments.js';
import type { OrgDepartment } from '../../shared/api/organizationWorkspace.js';
import { ConfirmDialog } from '../../shared/ConfirmDialog.js';
import { RichTextField } from '../../shared/RichTextField.js';
import { Button } from '../../shared/ui.js';
import { useAsyncData } from '../../shared/useAsyncData.js';
import { DepartmentTypesDialog } from './DepartmentTypesDialog.js';
import { ManagersSection } from './ManagersSection.js';
import { useOrg } from './orgContext.js';

function Details({ department }: { department: OrgDepartment }) {
  const { t } = useTranslation();
  const { act } = useOrg();
  const types = useAsyncData<DepartmentType[]>(() => listDepartmentTypes(), [], { unauthenticated: t('admin.sessionExpired', 'Your session expired. Sign in again.'), error: t('org.more.loadError') });
  const [code, setCode] = useState(department.code ?? '');
  const [typeId, setTypeId] = useState(department.departmentTypeId ?? '');
  const [description, setDescription] = useState(department.description ?? '');
  const [showTypes, setShowTypes] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const all = types.state.status === 'loaded' ? types.state.data : [];

  async function save(event: FormEvent) {
    event.preventDefault();
    await act(() => updateDepartment(department.id, { code: code.trim() || null, departmentTypeId: typeId || null, description: description.trim() || null }), t('org.card.saved'));
  }

  return (
    <>
      <form className="og-body" onSubmit={(event) => { void save(event); }} style={{ padding: 0 }}>
        <div className="og-grid">
          <label className="og-field">{t('org.more.code')}<input maxLength={60} onChange={(event) => setCode(event.target.value)} value={code} /></label>
          <label className="og-field">{t('org.more.type')}
            <select onChange={(event) => setTypeId(event.target.value)} value={typeId}>
              <option value="">{t('org.more.noType')}</option>
              {all.filter((type) => type.isActive || type.id === typeId).map((type) => <option key={type.id} value={type.id}>{type.name}</option>)}
            </select>
          </label>
        </div>
        <RichTextField label={t('org.more.description')} maxLength={1000} onChange={setDescription} value={description} />
        <div className="og-actions">
          <Button size="sm" type="submit">{t('org.more.saveDetails')}</Button>
          <Button onClick={() => setShowTypes(true)} size="sm" type="button" variant="secondary">{t('org.types.title')}</Button>
          <Link className="ds-button ds-button--secondary ds-button--sm" to={`/admin/departments/${department.id}/users`}>{t('org.more.members')}</Link>
          <Button onClick={() => setArchiving(true)} size="sm" type="button" variant="secondary">{t('org.more.archive')}</Button>
        </div>
      </form>
      {/* Outside the form: the types window has a form of its own. */}
      {showTypes ? <DepartmentTypesDialog onChanged={() => { void types.refresh(); }} onClose={() => setShowTypes(false)} types={all} /> : null}
      <ConfirmDialog
        cancelLabel={t('common.cancel', 'Cancel')}
        confirmLabel={t('org.more.archive')}
        message={t('org.more.archiveText', { name: department.name })}
        onCancel={() => setArchiving(false)}
        onConfirm={() => { setArchiving(false); void act(() => archiveDepartment(department.id), t('org.more.archived')); }}
        open={archiving}
        title={t('org.more.archiveTitle')}
      />
    </>
  );
}

/** What the department has besides the fields of the card: code, type, description, other heads, the archive. */
export function DepartmentMore({ department }: { department: OrgDepartment }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <details className="og-more" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>{t('org.more.title')}</summary>
      {open ? (
        <div className="og-body" style={{ padding: 0 }}>
          <Details department={department} key={`${department.id}|${department.code}|${department.departmentTypeId}|${department.description}`} />
          <ManagersSection departmentId={department.id} key={department.id} />
        </div>
      ) : null}
    </details>
  );
}
