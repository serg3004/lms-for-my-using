import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { clearFieldError, type FormValidationErrors } from '../../shared/formValidation.js';
import { RichTextField } from '../../shared/RichTextField.js';
import { Button } from '../../shared/ui.js';
import { WindowFrame } from '../../shared/windowFrame.js';
import { EMPTY_RULE_FORM, GroupRuleFields, type GroupRuleForm } from './GroupRuleFields.js';
import type { GroupStatus } from './types.js';

export type GroupFormValues = { name: string; location: string; description: string; status: GroupStatus };
type SaveState = { status: 'idle' | 'saving' | 'error'; message?: string };

const EMPTY_GROUP_FORM: GroupFormValues = { name: '', location: '', description: '', status: 'active' };

/** The fields, rule, errors and save state of one window (create or edit). */
export function useGroupForm() {
  const [form, setForm] = useState<GroupFormValues>(EMPTY_GROUP_FORM);
  const [rule, setRule] = useState<GroupRuleForm>(EMPTY_RULE_FORM);
  const [errors, setErrors] = useState<FormValidationErrors<'name'>>({});
  const [state, setState] = useState<SaveState>({ status: 'idle' });
  const reset = (values: GroupFormValues, nextRule: GroupRuleForm) => { setForm(values); setRule(nextRule); setErrors({}); setState({ status: 'idle' }); };
  const change = <K extends keyof GroupFormValues>(field: K, value: GroupFormValues[K]) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    if (field === 'name') setErrors((prev) => clearFieldError(prev, 'name'));
  };
  return { form, rule, errors, state, setRule, setErrors, setState, reset, change };
}

export type GroupFormState = ReturnType<typeof useGroupForm>;

/** The fields of an existing group that are rarely needed: where it is, what it is for and whether it is in use. */
function Extras({ idPrefix, fields }: { idPrefix: string; fields: GroupFormState }) {
  const { t } = useTranslation();
  const { form, change } = fields;
  return (
    <div className="og-body" style={{ padding: 0 }}>
      <label className="og-field">{t('admin.groups.fieldLocation', 'Location')}
        <input id={`${idPrefix}-location`} maxLength={120} onChange={(e) => change('location', e.target.value)} value={form.location} />
      </label>
      <RichTextField id={`${idPrefix}-description`} label={t('admin.groups.fieldDescription', 'Description')} maxLength={500} onChange={(next) => change('description', next)} value={form.description} />
      <label className="og-field">{t('admin.groups.fieldStatus', 'Status')}
        <select id={`${idPrefix}-status`} onChange={(e) => change('status', e.target.value as GroupStatus)} value={form.status}>
          <option value="active">{t('admin.groups.statusActive', 'Active')}</option>
          <option value="archived">{t('admin.groups.statusArchived', 'Archived')}</option>
        </select>
      </label>
    </div>
  );
}

/** The create / edit window of a group; `withStatus` marks the edit window, which also has the rarely needed fields. */
export function GroupFormDialog({ open, title, idPrefix, fields, withStatus, submitLabel, onSubmit, onClose }: {
  open: boolean;
  title: string;
  idPrefix: string;
  fields: GroupFormState;
  withStatus: boolean;
  submitLabel: string;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { form, errors, change } = fields;
  if (!open) return null;
  const saving = fields.state.status === 'saving';
  return (
    <WindowFrame
      footer={<>
        <Button onClick={onClose} type="button" variant="secondary">{t('admin.groups.cancel', 'Cancel')}</Button>
        <Button disabled={saving} form={`${idPrefix}-form`} type="submit">{saving ? t('admin.groups.saving', 'Saving...') : submitLabel}</Button>
      </>}
      onClose={onClose}
      open
      title={title}
    >
      <form className="og-body" id={`${idPrefix}-form`} noValidate onSubmit={onSubmit} style={{ padding: 0 }}>
        <label className="og-field">{t('admin.groups.fieldName', 'Name')}
          <input
            aria-describedby={errors.name ? `${idPrefix}-name-error` : undefined}
            aria-invalid={Boolean(errors.name)}
            id={`${idPrefix}-name`}
            maxLength={120}
            onChange={(e) => change('name', e.target.value)}
            placeholder={t('org.groups.namePlaceholder')}
            required
            value={form.name}
          />
        </label>
        {errors.name ? <p className="rp-note rp-note--error" id={`${idPrefix}-name-error`} role="alert">{errors.name}</p> : null}
        <GroupRuleFields idPrefix={idPrefix} form={fields.rule} onChange={fields.setRule} />
        {withStatus ? (
          <details className="og-more">
            <summary>{t('org.more.title')}</summary>
            <Extras fields={fields} idPrefix={idPrefix} />
          </details>
        ) : null}
        {fields.state.status === 'error' ? <p className="rp-note rp-note--error" role="alert">{fields.state.message}</p> : null}
      </form>
    </WindowFrame>
  );
}
