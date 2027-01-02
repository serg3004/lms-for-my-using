import { useEffect, useState } from 'react';
import type { TFunction } from 'i18next';

import { getChecklistWorkplaceSettings } from '../../shared/api/checklists.js';
import type { ChecklistGeolocationPolicy, ChecklistModuleSettings, ChecklistWorkplaceSettingsView } from '../../shared/api/types.js';
import { Button } from '../../shared/ui.js';
import { FeedbackOverride, GeolocationOverride, ObserversOverride, ResultColorsOverride, ThresholdsOverride } from './ChecklistModuleGroups.js';

/** The sheet inherits all four groups (geolocation is kept next to the other location controls). */
export const NO_MODULE_OVERRIDES: ChecklistModuleSettings = { thresholds: null, resultColors: null, feedbackVisibility: null, observers: null };

export const countModuleOverrides = (settings: ChecklistModuleSettings, locationPolicy: ChecklistGeolocationPolicy | '') =>
  Object.values(settings).filter((group) => group !== null).length + (locationPolicy === '' ? 0 : 1);

type Props = {
  value: ChecklistModuleSettings;
  onChange: (value: ChecklistModuleSettings) => void;
  /** PR 397: the geolocation override is the sheet's own policy; '' = as in the organization. */
  locationPolicy: ChecklistGeolocationPolicy | '';
  onResetLocation: () => void;
  disabled: boolean;
  /** Only an administrator changes who may observe a sheet (as for the organization). */
  canEditObservers: boolean;
  /** PR 416: the sheet has no points, so thresholds and result colours do not apply and are not shown. */
  withoutPoints?: boolean;
  t: TFunction;
};

/** The organization's settings the overrides start from; null while unread or unreadable. */
function useOrganizationSettings() {
  const [org, setOrg] = useState<ChecklistWorkplaceSettingsView | null>(null);
  useEffect(() => {
    let cancelled = false;
    getChecklistWorkplaceSettings().then((settings) => { if (!cancelled) setOrg(settings && typeof settings.highPerformanceThreshold === 'number' && settings.resultColors ? settings : null); }).catch(() => { if (!cancelled) setOrg(null); });
    return () => { cancelled = true; };
  }, []);
  return org;
}

/**
 * PR 397: per-sheet overrides of the module settings. Each group has an "As in the organization" switch (on
 * by default); switched off, it shows the same controls as the organization's settings, pre-filled from them.
 */
export function ChecklistModuleSettingsBlock({ value, onChange, locationPolicy, onResetLocation, disabled, canEditObservers, withoutPoints = false, t }: Props) {
  const org = useOrganizationSettings();
  const overridesCount = countModuleOverrides(value, locationPolicy);
  // Open from the start when the sheet already has its own settings; afterwards only the user opens or closes it.
  const [expanded, setExpanded] = useState(overridesCount > 0);
  const set = (patch: Partial<ChecklistModuleSettings>) => onChange({ ...value, ...patch });
  const group = { value, org, set, disabled, t };

  return (
    <details data-testid="checklist-module-settings" onToggle={(e) => setExpanded(e.currentTarget.open)} open={expanded}>
      <summary>{t('admin.checklists.moduleSettings.title', 'Module settings for this checklist')}</summary>
      <p className="admin-form__hint">
        {t('admin.checklists.moduleSettings.intro', 'By default the checklist uses the organization settings. Switch a group off “As in the organization” to set it for this checklist only.')}
      </p>

      {!withoutPoints && (
        <>
          <ThresholdsOverride {...group} />
          <ResultColorsOverride {...group} />
        </>
      )}

      <GeolocationOverride disabled={disabled} locationPolicy={locationPolicy} onReset={onResetLocation} org={org} t={t} />
      <FeedbackOverride {...group} />
      <ObserversOverride {...group} canEdit={canEditObservers} />

      {overridesCount > 0 && (
        <Button disabled={disabled} onClick={() => { onChange({ ...NO_MODULE_OVERRIDES, observers: canEditObservers ? null : value.observers }); onResetLocation(); }} type="button" variant="secondary">
          {t('admin.checklists.moduleSettings.resetAll', 'Reset all: as in the organization')}
        </Button>
      )}
    </details>
  );
}
