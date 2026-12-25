import type { FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { FormField } from '../../shared/adminPage.js';
import { PasswordInput } from '../../shared/PasswordInput.js';
import type { UserFieldView } from '../../shared/api/userFields.js';
import { CustomFieldInputs } from '../user-fields/CustomFieldInputs.js';
import { clearFieldError, type FormValidationErrors } from '../../shared/formValidation.js';
import { isNoEmail, USER_ROLES, USER_STATUSES, type UserForm, type UserFormField, type UserFormMode } from './model.js';

type Props = {
  /** PR 500: custom fields the caller may see; their inputs follow the standard ones. */
  fields?: UserFieldView[];
  departments?: Array<{ id: string; name: string }>;
  departmentsLoading?: boolean;
  departmentsError?: string | null;
  /** Stage 28.4: the groups to choose from (chips). */
  groups?: Array<{ id: string; name: string }>;
  form: UserForm; mode: UserFormMode; errors: FormValidationErrors<UserFormField>; message: string | null;
  isSaving: boolean; onChange: (form: UserForm) => void; onErrorsChange: (errors: FormValidationErrors<UserFormField>) => void;
  onSubmit: (event: FormEvent) => void;
};

type Change = (form: UserForm) => void;

/** Stage 28.4: the five roles as cards with a line of what the role may do (reference «Роль и доступ»); pressing the chosen card again clears the role. */
function RoleCards({ form, onChange }: { form: UserForm; onChange: Change }) {
  const { t } = useTranslation();
  return (
    <div aria-label={t('admin.users.fieldRole', 'Role')} className="rolegrid" role="radiogroup">
      {USER_ROLES.map((role) => (
        <button aria-checked={form.role === role} className={`rolec rolec--${role}${form.role === role ? ' on' : ''}`} key={role} onClick={() => onChange({ ...form, role: form.role === role ? '' : role })} role="radio" type="button">
          <i aria-hidden="true" />
          <b>{t(`admin.roles.options.${role}`, role)}</b>
          <small>{t(`people.user.roleHint.${role}`)}</small>
        </button>
      ))}
    </div>
  );
}

/** «Вход и доступ»: the status of an existing person, or how a new one gets in (invitation, own password, temporary password, no mailbox). */
function AccessFields({ form, mode, errors, onChange, field }: { form: UserForm; mode: UserFormMode; errors: FormValidationErrors<UserFormField>; onChange: Change; field: (name: UserFormField, value: string) => void }) {
  const { t } = useTranslation();
  return <>
    {mode === 'edit' && <div className="admin-form__row">
      <FormField id="user-status" label={t('admin.users.fieldStatus', 'Status')}><select id="user-status" value={form.status} onChange={(e) => onChange({ ...form, status: e.target.value as UserForm['status'] })}>{USER_STATUSES.map((x) => <option key={x} value={x}>{t(`admin.users.status.${x}`, x)}</option>)}</select></FormField>
      <FormField id="user-locale" label={t('admin.users.fieldLocale', 'Locale')} required><input id="user-locale" required value={form.locale} onChange={(e) => onChange({ ...form, locale: e.target.value })} /></FormField>
      <FormField id="user-timezone" label={t('admin.users.fieldTimezone', 'Timezone')} required><input id="user-timezone" required value={form.timezone} onChange={(e) => onChange({ ...form, timezone: e.target.value })} /></FormField>
    </div>}
    {mode === 'create' && <label><input checked={Boolean(form.noEmail)} onChange={(e) => onChange({ ...form, noEmail: e.target.checked, noEmailAccess: form.noEmailAccess ?? 'identity', password: '', temporaryPassword: false })} type="checkbox" /> {t('identity.admin.noEmail')}</label>}
    {mode === 'create' && form.noEmail && <FormField id="user-no-email-access" label={t('identity.admin.access')} hint={t('identity.admin.noEmailHint')}>
      <select id="user-no-email-access" value={form.noEmailAccess ?? 'identity'} onChange={(e) => onChange({ ...form, noEmailAccess: e.target.value as 'identity' | 'temporary' })}>
        <option value="identity">{t('identity.admin.accessIdentity')}</option>
        <option value="temporary">{t('identity.admin.accessTemporary')}</option>
      </select>
    </FormField>}
    {mode === 'edit' && isNoEmail(form.email) && <p>{t('identity.admin.noEmailHint')}</p>}
    {mode === 'create' && !form.noEmail && <>
      <FormField id="user-password" label={t('admin.users.fieldPasswordOptional', 'Password (optional)')} hint={t('admin.users.passwordInviteHint', 'Leave empty: the user will get an email invitation and set their own password.')} error={errors.password}><PasswordInput id="user-password" disabled={Boolean(form.temporaryPassword)} autoComplete="new-password" aria-describedby={errors.password ? 'user-password-error' : undefined} aria-invalid={Boolean(errors.password)} value={form.password} onChange={(e) => field('password', e.target.value)} /></FormField>
      <label><input checked={Boolean(form.temporaryPassword)} onChange={(e) => onChange({ ...form, password: e.target.checked ? '' : form.password, temporaryPassword: e.target.checked })} type="checkbox" /> {t('security.accessTemporary')}</label>
    </>}
  </>;
}

/** «Работа»: the department (a change moves the person), the position and the groups as chips. */
function WorkFields({ form, mode, departments, departmentsLoading, departmentsError, groups, onChange }: { form: UserForm; mode: UserFormMode; departments: Array<{ id: string; name: string }>; departmentsLoading: boolean; departmentsError?: string | null | undefined; groups: Array<{ id: string; name: string }>; onChange: Change }) {
  const { t } = useTranslation();
  const chosen = form.groupIds ?? [];
  const toggle = (id: string) => onChange({ ...form, groupIds: chosen.includes(id) ? chosen.filter((item) => item !== id) : [...chosen, id] });
  return <>
    <div className="admin-form__row">
      <FormField id="user-department" label={t('admin.users.fieldDepartment', 'Department')}>
        <select id="user-department" disabled={departmentsLoading || Boolean(departmentsError)} value={form.departmentId ?? ''} onChange={(e) => onChange({ ...form, departmentId: e.target.value })}>
          <option value="">{t('admin.users.noDepartmentOption', '— No department —')}</option>
          {departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}
        </select>
        {departmentsLoading && <p role="status">{t('admin.users.departmentsLoading', 'Loading departments…')}</p>}
        {departmentsError && <p role="alert">{departmentsError}</p>}
      </FormField>
      <FormField id="user-position" label={t('admin.users.fieldPosition', 'Position')}><input id="user-position" placeholder={t('people.user.phPosition')} value={form.position} onChange={(e) => onChange({ ...form, position: e.target.value })} /></FormField>
      {mode === 'edit' && <FormField id="user-shift" label={t('admin.users.fieldShift', 'Shift')}><input id="user-shift" value={form.shift} onChange={(e) => onChange({ ...form, shift: e.target.value })} /></FormField>}
    </div>
    {groups.length > 0 && <div className="admin-form__field"><span className="admin-form__label">{t('people.users.groupLabel')}</span>
      <div className="chips" role="group" aria-label={t('people.users.groupLabel')}>{groups.map((group) => <button aria-pressed={chosen.includes(group.id)} className={chosen.includes(group.id) ? 'on' : undefined} key={group.id} onClick={() => toggle(group.id)} type="button">{group.name}</button>)}</div>
    </div>}
  </>;
}

export function AdminUserForm({ fields = [], departments = [], departmentsLoading = false, departmentsError, groups = [], form, mode, errors, message, onChange, onErrorsChange, onSubmit }: Props) {
  const { t } = useTranslation();
  const field = (name: UserFormField, value: string) => {
    onChange({ ...form, [name]: value });
    onErrorsChange(clearFieldError(errors, name));
  };
  const hasMailbox = !(form.noEmail && mode === 'create') && !(mode === 'edit' && isNoEmail(form.email));
  return <form className="admin-form" id="admin-user-form" onSubmit={onSubmit}>
    <h4 className="sec">{t('admin.users.groupMain', 'Main')}</h4>
    <div className="admin-form__row">
      <FormField id="user-lastName" label={t('admin.users.fieldLastName', 'Last name')} required error={errors.lastName}><input autoFocus id="user-lastName" placeholder={t('people.user.phLast')} aria-describedby={errors.lastName ? 'user-lastName-error' : undefined} aria-invalid={Boolean(errors.lastName)} value={form.lastName} onChange={(e) => field('lastName', e.target.value)} /></FormField>
      <FormField id="user-firstName" label={t('admin.users.fieldFirstName', 'First name')} required error={errors.firstName}><input id="user-firstName" placeholder={t('people.user.phFirst')} aria-describedby={errors.firstName ? 'user-firstName-error' : undefined} aria-invalid={Boolean(errors.firstName)} value={form.firstName} onChange={(e) => field('firstName', e.target.value)} /></FormField>
      <FormField id="user-middleName" label={t('admin.users.fieldMiddleName', 'Middle name')}><input id="user-middleName" value={form.middleName} onChange={(e) => onChange({ ...form, middleName: e.target.value })} /></FormField>
    </div>
    <div className="admin-form__row">
      {hasMailbox && <FormField id="user-email" label={t('admin.users.fieldEmail', 'Email')} required error={errors.email}><input id="user-email" placeholder={t('people.user.phEmail')} type="email" aria-describedby={errors.email ? 'user-email-error' : undefined} aria-invalid={Boolean(errors.email)} value={form.email} onChange={(e) => field('email', e.target.value)} /></FormField>}
      <FormField id="user-phone" label={t('admin.users.fieldPhone', 'Phone')}><input id="user-phone" placeholder="+7 700 000 00 00" value={form.phone} onChange={(e) => onChange({ ...form, phone: e.target.value })} /></FormField>
    </div>
    <h4 className="sec">{t('people.user.sectionRole')}</h4>
    <RoleCards form={form} onChange={onChange} />
    <AccessFields errors={errors} field={field} form={form} mode={mode} onChange={onChange} />
    <h4 className="sec">{t('admin.users.groupWork', 'Work')}</h4>
    <WorkFields departments={departments} departmentsError={departmentsError} departmentsLoading={departmentsLoading} form={form} groups={groups} mode={mode} onChange={onChange} />
    {fields.length > 0 && <fieldset className="admin-form__group">
      <legend>{t('userFields.formSection')}</legend>
      <CustomFieldInputs fields={fields} values={form.customFields ?? {}} idPrefix="user-field" onChange={(key, value) => onChange({ ...form, customFields: { ...form.customFields, [key]: value } })} />
    </fieldset>}
    {message && <p className="admin-form__error" role="alert">{message}</p>}
  </form>;
}
