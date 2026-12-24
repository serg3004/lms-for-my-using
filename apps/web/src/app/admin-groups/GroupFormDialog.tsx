import { type FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { FormField } from '../../shared/adminPage.js';
import { clearFieldError, type FormValidationErrors } from '../../shared/formValidation.js';
import { FormActions, ModalDialog } from '../../shared/listPage.js';
import { RichTextField } from '../../shared/RichTextField.js';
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

/** The create / edit window of a group; `withStatus` adds the "Active / Archived" choice (edit only). */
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
  return (
    <ModalDialog open={open} onClose={onClose} title={title} closeLabel={t('admin.groups.close', 'Close')}>
      <form className="admin-form" onSubmit={onSubmit}>
        <FormField id={`${idPrefix}-name`} label={t('admin.groups.fieldName', 'Name')} required error={errors.name}>
          <input
            id={`${idPrefix}-name`}
            value={form.name}
            maxLength={120}
            aria-describedby={errors.name ? `${idPrefix}-name-error` : undefined}
            aria-invalid={Boolean(errors.name)}
            onChange={(e) => change('name', e.target.value)}
          />
        </FormField>
        <FormField id={`${idPrefix}-location`} label={t('admin.groups.fieldLocation', 'Location')}>
          <input id={`${idPrefix}-location`} value={form.location} maxLength={120} onChange={(e) => change('location', e.target.value)} />
        </FormField>
        <RichTextField id={`${idPrefix}-description`} label={t('admin.groups.fieldDescription', 'Description')} value={form.description} maxLength={500} onChange={(next) => change('description', next)} />
        <GroupRuleFields idPrefix={idPrefix} form={fields.rule} onChange={fields.setRule} />
        {withStatus ? (
          <FormField id={`${idPrefix}-status`} label={t('admin.groups.fieldStatus', 'Status')}>
            <select id={`${idPrefix}-status`} value={form.status} onChange={(e) => change('status', e.target.value as GroupStatus)}>
              <option value="active">{t('admin.groups.statusActive', 'Active')}</option>
              <option value="archived">{t('admin.groups.statusArchived', 'Archived')}</option>
            </select>
          </FormField>
        ) : null}
        {fields.state.status === 'error' ? <p className="admin-form__error" role="alert">{fields.state.message}</p> : null}
        <FormActions
          cancelLabel={t('admin.groups.cancel', 'Cancel')}
          submitLabel={submitLabel}
          savingLabel={t('admin.groups.saving', 'Saving...')}
          saving={fields.state.status === 'saving'}
          onCancel={onClose}
        />
      </form>
    </ModalDialog>
  );
}
