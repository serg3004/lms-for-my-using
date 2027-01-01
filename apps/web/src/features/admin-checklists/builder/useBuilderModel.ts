import type { TFunction } from 'i18next';
import type { ChecklistItemSummary, ChecklistScoringMode, ChecklistStatus, ChecklistSummary } from '../../../shared/api/types.js';
import { useContextMenu } from '../../../shared/ContextMenu.js';
import { noteAnswerOptions, type NoteAnswerOption } from '../ItemDetailsDialog.js';
import { useChecklistLayoutDnd } from '../ChecklistSortable.js';
import { useBlockSettings } from './useBlockSettings.js';
import { useBuilderAccess } from './useBuilderAccess.js';
import { useBuilderExtras } from './useBuilderExtras.js';
import { useBuilderTab } from './useBuilderTab.js';
import { useContextFields } from './useContextFields.js';
import { useGroupActions } from './useGroupActions.js';
import { useItemActions } from './useItemActions.js';
import { useLeaveBuilder } from './useLeaveBuilder.js';
import { useScaleLevels } from './useScaleLevels.js';
import { useSettingsDraft } from './useSettingsDraft.js';
import { useSheetRows } from './useSheetRows.js';
import { useSheetSaving } from './useSheetSaving.js';

export type BuilderProps = {
  checklist: ChecklistSummary;
  statusLabels: Record<ChecklistStatus, string>;
  scoringModeLabels: Record<ChecklistScoringMode, string>;
  onBack: () => void;
  onReload: () => Promise<void>;
  t: TFunction;
};

/** The settings that wait for «Save», with the tab, the leave question and the block window around them. */
function useBuilderSettings({ checklist, onBack, onReload, t }: BuilderProps, access: ReturnType<typeof useBuilderAccess>) {
  const { draft, set, reset } = useSettingsDraft(checklist, t);
  const tabs = useBuilderTab();
  const block = useBlockSettings(draft.appearance);
  const saving = useSheetSaving({ checklist, draft, canManageEditAccess: access.canManageEditAccess, tabs, onReload, t });
  const unsavedGuard = saving.hasUnsavedChanges && access.canEdit;
  const leaving = useLeaveBuilder(unsavedGuard, onBack);
  /** PR 417: "Cancel" in the unsaved bar: every settings field returns to what is stored on the server. */
  function discardChanges() {
    reset();
    saving.setSaveState({ status: 'idle' });
    saving.setHeaderError(null);
  }
  return { draft, set, tabs, block, saving, unsavedGuard, leaving, discardChanges };
}

/** Criteria, groups, general information and the sheet's scale, which are mostly saved at once. */
function useBuilderRows({ checklist, t }: BuilderProps, settings: ReturnType<typeof useBuilderSettings>) {
  const { draft, set, saving } = settings;
  const rows = useSheetRows(checklist);
  const groupActions = useGroupActions(checklist.id, rows, saving.setSaveState, t);
  const itemActions = useItemActions(checklist.id, rows, saving.setSaveState, t);
  const layoutDnd = useChecklistLayoutDnd({ items: rows.items, groups: rows.itemGroups, t, onCommit: (layout) => void itemActions.commitLayout(layout) });
  const context = useContextFields(checklist, saving.setSaveState, t);
  const levels = useScaleLevels(draft.scaleLevels, set.scaleLevels, t);
  /** PR 415: the answers that can open a criterion's explanation: its scale's levels, the sheet's levels, or "not ticked". */
  function noteOptionsFor(item: ChecklistItemSummary): NoteAnswerOption[] {
    const own = rows.scales.find((scale) => scale.id === item.scaleId)?.levels ?? item.scale?.levels ?? null;
    if (own) return noteAnswerOptions(own, t);
    if (draft.scoringMode === 'scale') return noteAnswerOptions(draft.scaleLevels.map((level) => ({ value: level.level, label: level.label })), t);
    return noteAnswerOptions(null, t);
  }
  return { ...rows, groupActions, itemActions, layoutDnd, context, levels, noteOptionsFor };
}

export function useBuilderModel(props: BuilderProps) {
  const access = useBuilderAccess(props.checklist);
  const settings = useBuilderSettings(props, access);
  const rows = useBuilderRows(props, settings);
  const extras = useBuilderExtras(props.checklist);
  // PR 413: right button / menu key / long press on a group, a criterion or a field of "General information".
  const rowMenu = useContextMenu<{ kind: 'group' | 'item' | 'field'; id: string }>();
  /** PR 417: Preview shows the saved sheet, so unsaved settings are saved first; a failed save keeps the editor as it is. */
  async function openPreview() {
    if (settings.saving.hasUnsavedChanges && access.canEdit && !(await settings.saving.saveSettings('header'))) return;
    extras.setPreviewOpen(true);
  }
  return { ...props, access, ...settings, ...rows, extras, rowMenu, openPreview };
}

export type BuilderModel = ReturnType<typeof useBuilderModel>;
