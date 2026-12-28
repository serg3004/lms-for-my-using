import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AdminPageHeader, AdminPageLayout, type AdminNavItem } from '../../shared/adminPage.js';
import { ConfirmDialog } from '../../shared/ConfirmDialog.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { useSession } from '../../shared/session.js';
import { SaveBar } from '../../shared/settingsParts.js';
import { Button, PageState } from '../../shared/ui.js';
import { CustomRolesSwitch } from '../admin-custom-roles/CustomRolesSwitch.js';
import { AccessCheck } from './AccessCheck.js';
import { MatrixTable } from './MatrixTable.js';
import { MatrixToolbar } from './MatrixToolbar.js';
import { useRoleMatrix } from './useRoleMatrix.js';

type Matrix = ReturnType<typeof useRoleMatrix>;

function MatrixBody({ matrix, highlight }: { matrix: Matrix; highlight: string }) {
  const { currentUser } = useSession();
  const [query, setQuery] = useState('');
  return (
    <>
      {currentUser && matrix.roles.some((role) => !role.system) ? <CustomRolesSwitch onlyWhenOff organizationId={currentUser.organizationId} /> : null}
      <MatrixToolbar onCopy={matrix.copy} onQuery={setQuery} query={query} roles={matrix.roles} />
      <MatrixTable draft={matrix.draft} highlight={highlight} onDraft={(next) => matrix.update(next)} query={query} roles={matrix.roles} />
      <AccessCheck draft={matrix.draft} />
      <SaveBar busy={matrix.busy} dirty={matrix.dirty} message={matrix.status} onCancel={matrix.cancel} onSave={() => void matrix.save()} />
    </>
  );
}

/** Stage 28.9: the matrix «Роли и права»: 30 rights by group for every role; changes work after saving. */
export function PermissionMatrix({ highlight }: { highlight: string }) {
  const { t } = useTranslation();
  const matrix = useRoleMatrix();
  const [resetting, setResetting] = useState(false);
  const { state } = matrix;
  const navItems: AdminNavItem[] = [{ label: t('access.matrix.title'), href: '/admin/custom-roles', isCurrent: true }];

  return (
    <AdminPageLayout brandLabel={t('admin.navLink', 'Admin')} navItems={navItems} sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')}>
      <div className="ac-page">
        <AdminPageHeader
          eyebrow={t('access.eyebrow')}
          primary={<Button disabled={state.status !== 'ready'} onClick={() => setResetting(true)} type="button" variant="secondary"><LineIcon name="refresh" size={18} /> {t('access.matrix.reset')}</Button>}
          subtitle={t('access.matrix.subtitle')}
          title={t('access.matrix.title')}
        />
        {state.status === 'loading' ? <p role="status">{t('access.matrix.loading')}</p> : null}
        {state.status === 'error' ? <PageState message={t(state.forbidden ? 'access.matrix.forbidden' : 'access.matrix.loadError')} variant="error" /> : null}
        {state.status === 'ready' ? <MatrixBody highlight={highlight} matrix={matrix} /> : null}
      </div>
      <ConfirmDialog
        cancelLabel={t('access.cards.form.cancel')}
        confirmLabel={t('access.matrix.resetConfirm')}
        message={t('access.matrix.resetText')}
        onCancel={() => setResetting(false)}
        onConfirm={() => { setResetting(false); matrix.reset(); }}
        open={resetting}
        title={t('access.matrix.resetTitle')}
      />
    </AdminPageLayout>
  );
}
