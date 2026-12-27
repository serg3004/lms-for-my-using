import { useTranslation } from 'react-i18next';

import { restoreDepartment } from '../../shared/api/departments.js';
import type { OrgDepartment } from '../../shared/api/organizationWorkspace.js';
import { Button } from '../../shared/ui.js';
import { useOrg } from './orgContext.js';

/** Departments in the archive, each can be brought back. */
export function ArchivedDepartments({ departments }: { departments: OrgDepartment[] }) {
  const { t } = useTranslation();
  const { act } = useOrg();
  if (departments.length === 0) return null;
  return (
    <details className="og-more hd-card" style={{ padding: '14px 20px' }}>
      <summary>{t('org.more.archiveList', { count: departments.length })}</summary>
      <ul className="og-people">
        {departments.map((department) => (
          <li key={department.id}>
            <div><b>{department.name}</b></div>
            <Button onClick={() => { void act(() => restoreDepartment(department.id), t('org.card.saved')); }} size="sm" type="button" variant="secondary">{t('org.types.restore')}</Button>
          </li>
        ))}
      </ul>
    </details>
  );
}
