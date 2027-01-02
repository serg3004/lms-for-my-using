import { useId, useState } from 'react';
import type { TFunction } from 'i18next';

import type { ChecklistFeedbackVisibility, ChecklistGeolocationPolicy, ChecklistModuleSettings, ChecklistWorkplaceSettingsView } from '../../shared/api/types.js';
import { ColorField } from '../../shared/ColorField.js';
import { Button, Select } from '../../shared/ui.js';
import { ObserverEligibilityFields } from '../admin-checklist-sessions/ObserverEligibilityFields.js';
import { ChecklistCheckboxOption } from './ChecklistHelpTip.js';

/** What every group of overrides works with; `org` is null until the organization's settings are read. */
export type ModuleGroupProps = {
  value: ChecklistModuleSettings;
  org: ChecklistWorkplaceSettingsView | null;
  set: (patch: Partial<ChecklistModuleSettings>) => void;
  disabled: boolean;
  t: TFunction;
};

const inheritHint = (t: TFunction, text: string | null) => (text === null ? '' : `${t('admin.checklists.moduleSettings.orgNow', 'In the organization now')}: ${text}`);

export function ThresholdsOverride({ value, org, set, disabled, t }: ModuleGroupProps) {
  const id = useId();
  const lowOk = !value.thresholds || value.thresholds.low < value.thresholds.high;
  return (
    <>
      <ChecklistCheckboxOption
        label={t('admin.checklists.moduleSettings.thresholds', 'Result thresholds: as in the organization')}
        hint={inheritHint(t, org ? `${org.highPerformanceThreshold}% / ${org.lowThreshold === null ? '—' : `${org.lowThreshold}%`}` : null)}
        checked={value.thresholds === null}
        disabled={disabled}
        onChange={(inherit) => set({ thresholds: inherit ? null : { high: org?.highPerformanceThreshold ?? 90, low: org?.lowThreshold ?? Math.min(50, (org?.highPerformanceThreshold ?? 90) - 1) } })}
      />
      {value.thresholds && (
        <div className="admin-form__field">
          <label htmlFor={`${id}-high`}>{t('admin.checklists.settings.highPerformanceThreshold', 'High-performance threshold')}</label>
          <input disabled={disabled} id={`${id}-high`} max={100} min={0} onChange={(e) => set({ thresholds: { ...value.thresholds!, high: Number(e.target.value) } })} type="number" value={value.thresholds.high} />
          <label htmlFor={`${id}-low`}>{t('admin.checklists.settings.lowThreshold', 'Low-result threshold')}</label>
          <input aria-describedby={`${id}-low-error`} aria-invalid={!lowOk} disabled={disabled} id={`${id}-low`} max={100} min={0} onChange={(e) => set({ thresholds: { ...value.thresholds!, low: Number(e.target.value) } })} type="number" value={value.thresholds.low} />
          {!lowOk && <p className="learner-quiz__submit-error" id={`${id}-low-error`} role="alert">{t('admin.checklists.settings.thresholdOrderError', 'The low threshold must be below the high-performance threshold.')}</p>}
        </div>
      )}
    </>
  );
}

export function ResultColorsOverride({ value, org, set, disabled, t }: ModuleGroupProps) {
  return (
    <>
      <ChecklistCheckboxOption
        label={t('admin.checklists.moduleSettings.colors', 'Result colours: as in the organization')}
        hint={inheritHint(t, org ? `${org.resultColors.low} / ${org.resultColors.mid} / ${org.resultColors.high}` : null)}
        checked={value.resultColors === null}
        disabled={disabled}
        onChange={(inherit) => set({ resultColors: inherit ? null : { ...(org?.resultColors ?? { low: '#C62828', mid: '#F9A825', high: '#2E7D32' }) } })}
      />
      {value.resultColors && (
        <fieldset className="admin-form__field" style={{ minWidth: 0 }}>
          <legend>{t('admin.checklists.settings.resultColors.title', 'Result colours')}</legend>
          {(['low', 'mid', 'high'] as const).map((band) => (
            <div className="admin-form__field" key={band}>
              <ColorField
                disabled={disabled}
                label={t(`admin.checklists.settings.resultColors.${band}Label`, band)}
                onChange={(color) => set({ resultColors: { ...value.resultColors!, [band]: color } })}
                value={value.resultColors![band]}
              />
            </div>
          ))}
        </fieldset>
      )}
    </>
  );
}

const policyLabel = (t: TFunction, policy: ChecklistGeolocationPolicy) =>
  policy === 'off' ? t('admin.checklists.settings.geolocationOff', 'Off')
    : policy === 'required' ? t('admin.checklists.settings.geolocationRequired', 'Required')
      : t('admin.checklists.settings.geolocationOptional', 'Optional');

export function GeolocationOverride({ locationPolicy, org, onReset, disabled, t }: {
  locationPolicy: ChecklistGeolocationPolicy | ''; org: ChecklistWorkplaceSettingsView | null; onReset: () => void; disabled: boolean; t: TFunction;
}) {
  return (
    <div className="admin-form__field">
      <p>
        <strong>{t('admin.checklists.moduleSettings.geolocation', 'Geolocation')}:</strong>{' '}
        {locationPolicy === ''
          ? `${t('admin.checklists.moduleSettings.asOrg', 'As in the organization')}${org ? ` (${policyLabel(t, org.defaultGeolocationPolicy)})` : ''}`
          : policyLabel(t, locationPolicy)}
      </p>
      <p className="admin-form__hint">{t('admin.checklists.moduleSettings.geolocationHint', 'Set with “Record location” above.')}</p>
      {locationPolicy !== '' && <Button disabled={disabled} onClick={onReset} type="button" variant="secondary">{t('admin.checklists.moduleSettings.resetOne', 'As in the organization')}</Button>}
    </div>
  );
}

export function FeedbackOverride({ value, org, set, disabled, t }: ModuleGroupProps) {
  const feedbackLabel = (visibility: ChecklistFeedbackVisibility) => visibility === 'live'
    ? t('admin.checklists.settings.feedbackLive', 'As the observer records it')
    : t('admin.checklists.settings.feedbackAfterCompletion', 'After the session is completed');
  return (
    <>
      <ChecklistCheckboxOption
        label={t('admin.checklists.moduleSettings.feedback', 'Feedback visibility: as in the organization')}
        hint={inheritHint(t, org ? feedbackLabel(org.feedbackVisibility) : null)}
        checked={value.feedbackVisibility === null}
        disabled={disabled}
        onChange={(inherit) => set({ feedbackVisibility: inherit ? null : org?.feedbackVisibility ?? 'after_completion' })}
      />
      {value.feedbackVisibility && (
        <Select
          disabled={disabled}
          label={t('admin.checklists.settings.feedbackVisibility', 'When learners see session feedback')}
          onChange={(e) => set({ feedbackVisibility: e.target.value as ChecklistFeedbackVisibility })}
          value={value.feedbackVisibility}
        >
          <option value="after_completion">{feedbackLabel('after_completion')}</option>
          <option value="live">{feedbackLabel('live')}</option>
        </Select>
      )}
    </>
  );
}

export function ObserversOverride({ value, org, set, disabled, canEdit, t }: ModuleGroupProps & { canEdit: boolean }) {
  const [selectedUsers, setSelectedUsers] = useState<NonNullable<ChecklistWorkplaceSettingsView['selectedObserverUsers']>>([]);
  const eligibilityLabel = (eligibility: ChecklistWorkplaceSettingsView['observerEligibility']) => t(
    eligibility === 'any_user' ? 'admin.checklists.settings.observers.anyUser'
      : eligibility === 'selected_users' ? 'admin.checklists.settings.observers.selectedUsers' : 'admin.checklists.settings.observers.selectedRoles',
  );
  return (
    <>
      <ChecklistCheckboxOption
        label={t('admin.checklists.moduleSettings.observers', 'Who may observe: as in the organization')}
        hint={canEdit
          ? inheritHint(t, org ? eligibilityLabel(org.observerEligibility) : null)
          : t('admin.checklists.moduleSettings.observersAdminOnly', 'Only an administrator can change who may observe this checklist.')}
        checked={value.observers === null}
        disabled={disabled || !canEdit}
        onChange={(inherit) => set({ observers: inherit ? null : { eligibility: org?.observerEligibility ?? 'selected_roles', roles: org?.observerRoles ?? ['instructor', 'manager', 'admin'], userIds: org?.observerUserIds ?? [] } })}
      />
      {value.observers && canEdit && org && (
        <ObserverEligibilityFields
          onChange={(patch) => {
            if (patch.selectedObserverUsers) setSelectedUsers(patch.selectedObserverUsers);
            set({
              observers: {
                eligibility: patch.observerEligibility ?? value.observers!.eligibility,
                roles: patch.observerRoles ?? value.observers!.roles,
                userIds: patch.observerUserIds ?? value.observers!.userIds,
              },
            });
          }}
          settings={{ ...org, observerEligibility: value.observers.eligibility, observerRoles: value.observers.roles, observerUserIds: value.observers.userIds, selectedObserverUsers: selectedUsers }}
          t={t}
        />
      )}
    </>
  );
}
