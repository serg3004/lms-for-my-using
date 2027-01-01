import { PANEL_WIDTH } from './ChecklistBlockSettings.js';
import { BuilderDialogs } from './builder/BuilderDialogs.js';
import { BuilderHead } from './builder/BuilderHead.js';
import { BuilderNotices } from './builder/BuilderNotices.js';
import { BuilderTabsBar } from './builder/BuilderTabsBar.js';
import { BuilderWindows } from './builder/BuilderWindows.js';
import { MainTab } from './builder/MainTab.js';
import { RowMenu } from './builder/RowMenu.js';
import { SettingsTab } from './builder/SettingsTab.js';
import { useBuilderModel, type BuilderProps } from './builder/useBuilderModel.js';

/** The editor of one observation sheet; its parts live in `builder/`. */
export function ChecklistBuilder(props: BuilderProps) {
  const m = useBuilderModel(props);
  const { block } = m;
  return (
    // PR 440: while the settings window is open the whole sheet (page header, tabs, "Save", blocks) moves aside by its width
    // (or up by its height on a narrow screen), so nothing is hidden under the window.
    <div className="admin-builder" data-testid="checklist-builder" style={block.target ? (block.narrowScreen ? { paddingBottom: '55vh' } : { paddingInlineEnd: PANEL_WIDTH + 16 }) : undefined}>
      {!m.access.canEdit && <p className="ui-state ui-state--warning admin-inline-banner" role="status">{m.t('admin.checklists.readOnlyNotice', 'Only the creator or an administrator can edit this checklist. You can view it.')}</p>}
      <BuilderHead m={m} />
      <BuilderNotices m={m} />
      <BuilderTabsBar m={m} />
      <MainTab m={m} />
      <SettingsTab m={m} />
      <BuilderDialogs m={m} />
      <BuilderWindows m={m} />
      <RowMenu m={m} />
    </div>
  );
}
