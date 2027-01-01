import { AfterCheckCard } from '../AfterCheckCard.js';
import { LearnerSettings } from './LearnerSettings.js';
import { LocationSettings } from './LocationSettings.js';
import { ScoringSettings } from './ScoringSettings.js';
import { TakingSettings } from './TakingSettings.js';
import type { BuilderModel } from './useBuilderModel.js';

export function SettingsTab({ m }: { m: BuilderModel }) {
  const { draft, set, checklist, access } = m;
  const open = m.tabs.tab === 'settings';
  return <div aria-labelledby="checklist-tab-settings" hidden={!open} id="checklist-panel-settings" role="tabpanel" style={open ? { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 380px), 1fr))', gap: 20, alignItems: 'start' } : undefined}>
    <ScoringSettings m={m} />
    <TakingSettings m={m} />
    <LearnerSettings m={m} />
    <AfterCheckCard checklistId={checklist.id} status={checklist.status} roles={access.roles} disabled={!access.canEdit} signatureRequired={draft.signatureRequired} onSignature={set.signatureRequired} tasks={draft.tasks} onTasks={set.tasks} />
    <LocationSettings m={m} />
  </div>;
}
