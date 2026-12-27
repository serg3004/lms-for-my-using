import { useTranslation } from 'react-i18next';

import { ArchivedDepartments } from './ArchivedDepartments.js';
import { ChartTab } from './ChartTab.js';
import { CompetencyTab } from './CompetencyTab.js';
import { DepartmentCard } from './DepartmentCard.js';
import { GroupsTab } from './GroupsTab.js';
import { HistoryTab } from './HistoryTab.js';
import { useOrg } from './orgContext.js';
import { PlacesTab } from './PlacesTab.js';
import { StructureTree } from './StructureTree.js';
import { SyncTab } from './SyncTab.js';
import { TeamTab } from './TeamTab.js';
import type { OrgDepartment } from '../../shared/api/organizationWorkspace.js';

export const ORG_TABS = ['tree', 'chart', 'groups', 'hist', 'team', 'comp', 'places', 'sync'] as const;
export type OrgTab = (typeof ORG_TABS)[number];

function TreeTab({ archived }: { archived: OrgDepartment[] }) {
  const { t } = useTranslation();
  const { index, selectedId } = useOrg();
  const department = selectedId ? index.byId.get(selectedId) : undefined;
  return (
    <div className="og-stack">
      {department ? (
        <div className="og-split">
          <section className="hd-card">
            <header className="og-head"><div><h2>{t('org.structure')}</h2></div><em className="og-count">{t('org.peopleTotal', { count: index.people.length })}</em></header>
            <StructureTree />
          </section>
          <DepartmentCard department={department} key={department.id} />
        </div>
      ) : <p className="og-empty">{t('org.empty')}</p>}
      <ArchivedDepartments departments={archived} />
    </div>
  );
}

type Props = {
  tab: OrgTab;
  counts: Partial<Record<OrgTab, number>>;
  revision: number;
  onOpen: (tab: OrgTab) => void;
  onReload: () => void;
  archived?: OrgDepartment[];
};

/** The strip of tabs and the chosen one. */
export function OrgTabs({ tab, counts, revision, onOpen, onReload, archived = [] }: Props) {
  const { t } = useTranslation();
  const panel = () => {
    if (tab === 'chart') return <ChartTab />;
    if (tab === 'groups') return <GroupsTab onChanged={onReload} />;
    if (tab === 'hist') return <HistoryTab revision={revision} />;
    if (tab === 'team') return <TeamTab />;
    if (tab === 'comp') return <CompetencyTab onChanged={onReload} />;
    if (tab === 'places') return <PlacesTab />;
    if (tab === 'sync') return <SyncTab onImported={onReload} />;
    return <TreeTab archived={archived} />;
  };
  return (
    <>
      <div className="an-tabs2 og-tabs">
        <div aria-label={t('org.tabs.label')} role="tablist">
          {ORG_TABS.map((item) => (
            <button aria-controls="org-panel" aria-selected={tab === item} id={`org-tab-${item}`} key={item} onClick={() => onOpen(item)} role="tab" type="button">
              {t(`org.tabs.${item}`)}
              {counts[item] !== undefined ? <em className="og-count">{counts[item]}</em> : null}
            </button>
          ))}
        </div>
      </div>
      <div aria-labelledby={`org-tab-${tab}`} id="org-panel" role="tabpanel">{panel()}</div>
    </>
  );
}
