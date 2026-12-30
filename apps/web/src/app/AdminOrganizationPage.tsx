import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';

import { indexOrganization } from '../features/organization/model.js';
import { OrgContext } from '../features/organization/orgContext.js';
import { OrgSearch } from '../features/organization/OrgSearch.js';
import { PasteStructure } from '../features/organization/PasteStructure.js';
import { SetupGuide } from '../features/organization/SetupGuide.js';
import { useOrgScreen } from '../features/organization/useOrgScreen.js';
import { OrgTabs, ORG_TABS, type OrgTab } from '../features/organization/OrgTabs.js';
import { DepartmentDialog } from '../features/organization/DepartmentDialog.js';
import { TransferDialog } from '../features/organization/TransferDialog.js';
import { AdminPageHeader, AdminPageLayout, type AdminNavItem } from '../shared/adminPage.js';
import { getCompetencies, getOrgStructureCounts } from '../shared/api/org-structure-admin.js';
import { getOrgOverview, getTransfers } from '../shared/api/organizationWorkspace.js';
import { LineIcon } from '../shared/lineIcons.js';
import { useObjectDialogs } from '../shared/objectAccess/ObjectDialogs.js';
import { Button, PageState } from '../shared/ui.js';
import { useAsyncData } from '../shared/useAsyncData.js';

async function loadOrganization() {
  const [overview, counts, transfers, competencies] = await Promise.all([getOrgOverview(), getOrgStructureCounts(), getTransfers(), getCompetencies()]);
  return { ...overview, groups: counts.groups, positions: counts.positions, transfers: transfers.length, competencies: competencies.competencies.length };
}

function Content() {
  const { t } = useTranslation();
  const access = useObjectDialogs();
  const [params, setParams] = useSearchParams();
  const tab: OrgTab = ORG_TABS.find((item) => item === params.get('tab')) ?? 'tree';
  const { state, refresh } = useAsyncData(loadOrganization, [], { unauthenticated: t('admin.sessionExpired', 'Your session expired. Sign in again.'), error: t('org.loadError') });
  const data = state.status === 'loaded' ? state.data : null;
  const index = useMemo(() => (data ? indexOrganization(data.departments, data.people) : null), [data]);
  const { screen, newParent, setNewParent, transfer, setTransfer, revision, toast } = useOrgScreen(index, refresh);
  const [pasting, setPasting] = useState(false);

  if (!data || !screen) {
    return <PageState message={state.status === 'loading' || state.status === 'loaded' ? t('org.loading') : state.message} title={t('org.title')} variant={state.status === 'loading' ? 'loading' : 'error'} />;
  }

  const chosen = screen.selectedId ? screen.index.byId.get(screen.selectedId) : undefined;
  const open = (next: OrgTab) => setParams(next === 'tree' ? {} : { tab: next }, { replace: true });
  const showsDepartment = tab === 'tree' || tab === 'chart' || tab === 'team';

  return (
    <OrgContext.Provider value={screen}>
      <AdminPageHeader
        eyebrow={t('org.eyebrow')}
        primary={<>
          {chosen ? <Button onClick={() => access.open({ kind: 'access', type: 'department', id: chosen.id, title: chosen.name })} className="og-access" size="sm" type="button" variant="secondary"><LineIcon name="lock" size={16} />{t('org.access')}</Button> : null}
          <Button onClick={() => screen.openNewDepartment(null)} type="button" variant="secondary"><LineIcon name="plus" size={16} />{t('org.addTop')}</Button>
          <Button onClick={() => setPasting(true)} type="button" variant="secondary"><LineIcon name="upload" size={16} />{t('org.paste.open')}</Button>
        </>}
        subtitle={t('org.subtitle')}
        title={t('org.title')}
      />
      <div className="og-page">
        <SetupGuide onPaste={() => setPasting(true)} positions={data.positions} />
        <OrgSearch onFound={() => { if (!showsDepartment) open('tree'); }} />
        <OrgTabs
          counts={{ tree: screen.index.departments.length, groups: data.groups, hist: data.transfers, comp: data.competencies }}
          archived={data.departments.filter((department) => department.status !== 'active')}
          onOpen={open}
          onReload={() => { void refresh(); }}
          revision={revision}
          tab={tab}
        />
      </div>
      {newParent ? <DepartmentDialog onClose={() => setNewParent(null)} parentId={newParent.parentId} /> : null}
      {pasting ? <PasteStructure onClose={() => setPasting(false)} onImported={() => { void refresh(); }} /> : null}
      {transfer ? <TransferDialog into={transfer.into} onClose={() => setTransfer(null)} preselected={transfer.userIds} /> : null}
      {toast.node}
    </OrgContext.Provider>
  );
}

/** Stage 28.8: the organisation on one screen: departments, chart, groups, history, team, competencies, places and import. */
export function AdminOrganizationPage() {
  const { t } = useTranslation();
  const navItems: AdminNavItem[] = [{ label: t('org.title'), href: '/admin/departments', isCurrent: true }];
  return (
    <AdminPageLayout brandLabel={t('admin.navLink', 'Admin')} navItems={navItems} sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')}>
      <Content />
    </AdminPageLayout>
  );
}
