import type { FormEvent, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { PasswordInput } from '../../shared/PasswordInput.js';
import type { UserFieldView } from '../../shared/api/userFields.js';
import { CustomFieldInputs } from '../user-fields/CustomFieldInputs.js';
import { clearFieldError, type FormValidationErrors } from '../../shared/formValidation.js';
import { isNoEmail, USER_ROLES, USER_STATUSES, type UserForm, type UserFormField, type UserFormMode } from './model.js';

type Department = { id: string; name: string; parentId?: string | null };
type Position = { id: string; title: string };

/** The value of the option that keeps a position typed earlier that the catalog does not have. */
const TYPED = 'typed';

/** Stage 28.9: the position of the catalog, so that its courses are assigned; a text typed earlier stays until replaced. */
function PositionField({ form, positions, onChange }: { form: UserForm; positions: Position[]; onChange: Change }) {
  const { t } = useTranslation();
  const label = t('admin.users.fieldPosition', 'Position');
  if (positions.length === 0) return <Fld id="user-position" label={label}><input className="lr-input" id="user-position" placeholder={t('people.user.phPosition')} value={form.position} onChange={(e) => onChange({ ...form, position: e.target.value })} /></Fld>;
  const named = form.position.trim().toLowerCase();
  const chosen = form.positionId === null ? '' : positions.find((item) => item.id === form.positionId)?.id
    ?? positions.find((item) => item.title.trim().toLowerCase() === named)?.id
    ?? (named ? TYPED : '');
  const choose = (id: string) => {
    const position = positions.find((item) => item.id === id);
    onChange({ ...form, position: position?.title ?? '', positionId: position?.id ?? null });
  };
  return <Fld hint={chosen && chosen !== TYPED && !form.departmentId ? t('people.user.positionNeedsDepartment') : undefined} id="user-position" label={label}>
    <select className="lr-input" id="user-position" value={chosen} onChange={(e) => choose(e.target.value)}>
      <option value="">{t('people.user.noPosition')}</option>
      {chosen === TYPED && <option value={TYPED}>{t('people.user.unknownPosition', { title: form.position })}</option>}
      {positions.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
    </select>
  </Fld>;
}

type Props = {
  /** The window's «More» button: what the reference does not have is out of the way until asked for. */
  more?: boolean;
  /** PR 500: custom fields the caller may see; their inputs follow the standard ones. */
  fields?: UserFieldView[];
  departments?: Department[];
  departmentsLoading?: boolean;
  departmentsError?: string | null;
  /** Stage 28.9: the positions of the catalog; without them the position is typed. */
  positions?: Position[];
  /** Stage 28.4: the groups to choose from (chips). */
  groups?: Array<{ id: string; name: string }>;
  form: UserForm; mode: UserFormMode; errors: FormValidationErrors<UserFormField>; message: string | null;
  isSaving: boolean; onChange: (form: UserForm) => void; onErrorsChange: (errors: FormValidationErrors<UserFormField>) => void;
  onSubmit: (event: FormEvent) => void;
};

type Change = (form: UserForm) => void;
type Field = (name: UserFormField, value: string) => void;

/** The order of the role cards in the reference. */
const ROLE_CARDS = ['admin', 'manager', 'instructor', 'mentor', 'learner'] as const satisfies typeof USER_ROLES[number][];

/** A field of the window: the label, the control and its error. */
function Fld({ id, label, hint, error, children }: { id: string; label: string; hint?: string | undefined; error?: string | undefined; children: ReactNode }) {
  return <div className="lr-field">
    <label htmlFor={id}>{label}</label>
    {children}
    {hint && !error ? <small>{hint}</small> : null}
    {error ? <p className="admin-form__field-error" id={`${id}-error`} role="alert">{error}</p> : null}
  </div>;
}

const invalid = (id: string, error: string | undefined) => ({ 'aria-describedby': error ? `${id}-error` : undefined, 'aria-invalid': Boolean(error) });

/** «Основное»: the name and how to reach the person. */
function MainFields({ form, errors, hasMailbox, onChange, field }: { form: UserForm; errors: FormValidationErrors<UserFormField>; hasMailbox: boolean; onChange: Change; field: Field }) {
  const { t } = useTranslation();
  return <div className="lr-fgrid">
    <Fld error={errors.lastName} id="user-lastName" label={t('admin.users.fieldLastName', 'Last name')}><input autoFocus className="lr-input" id="user-lastName" placeholder={t('people.user.phLast')} {...invalid('user-lastName', errors.lastName)} value={form.lastName} onChange={(e) => field('lastName', e.target.value)} /></Fld>
    <Fld error={errors.firstName} id="user-firstName" label={t('admin.users.fieldFirstName', 'First name')}><input className="lr-input" id="user-firstName" placeholder={t('people.user.phFirst')} {...invalid('user-firstName', errors.firstName)} value={form.firstName} onChange={(e) => field('firstName', e.target.value)} /></Fld>
    {hasMailbox && <Fld error={errors.email} id="user-email" label={t('people.user.email')}><input className="lr-input" id="user-email" placeholder={t('people.user.phEmail')} type="email" {...invalid('user-email', errors.email)} value={form.email} onChange={(e) => field('email', e.target.value)} /></Fld>}
    <Fld id="user-phone" label={t('admin.users.fieldPhone', 'Phone')}><input className="lr-input" id="user-phone" placeholder="+7 700 000 00 00" value={form.phone} onChange={(e) => onChange({ ...form, phone: e.target.value })} /></Fld>
  </div>;
}

/** Stage 28.4: the five roles as cards with a line of what the role may do (reference «Роль и доступ»); while editing, pressing the chosen card again clears the role. */
function RoleCards({ form, mode, onChange }: { form: UserForm; mode: UserFormMode; onChange: Change }) {
  const { t } = useTranslation();
  return <div className="lr-field">
    <span>{t('people.user.roleInSystem')}</span>
    <div aria-label={t('admin.users.fieldRole', 'Role')} className="rolegrid" role="radiogroup">
      {ROLE_CARDS.map((role) => (
        <button aria-checked={form.role === role} className={`rolec rolec--${role}${form.role === role ? ' on' : ''}`} key={role} onClick={() => onChange({ ...form, role: mode === 'edit' && form.role === role ? '' : role })} role="radio" type="button">
          <i aria-hidden="true" />
          <b>{t(`admin.roles.options.${role}`, role)}</b>
          <small>{t(`people.user.roleHint.${role}`)}</small>
        </button>
      ))}
    </div>
  </div>;
}

/** Under the roles: the status of an existing person, or whether a new one gets the invitation by mail (without it the server makes a temporary password). */
function StatusOrInvite({ form, mode, onChange }: { form: UserForm; mode: UserFormMode; onChange: Change }) {
  const { t } = useTranslation();
  if (mode === 'edit') return <div className="lr-field">
    <span>{t('admin.users.fieldStatus', 'Status')}</span>
    <div aria-label={t('admin.users.fieldStatus', 'Status')} className="lr-seg" role="radiogroup">
      {USER_STATUSES.map((status) => <button aria-checked={form.status === status} key={status} onClick={() => onChange({ ...form, status })} role="radio" type="button">{t(`admin.users.status.${status}`, status)}</button>)}
    </div>
  </div>;
  if (form.noEmail) return null;
  const invite = !form.password && !form.temporaryPassword;
  return <label className="ufm-chk"><input checked={invite} onChange={(e) => onChange({ ...form, password: '', temporaryPassword: !e.target.checked })} type="checkbox" /> {t('people.user.invite')}</label>;
}

/** «Работа»: the department (a change moves the person), the position and the groups as chips. */
function WorkFields({ form, departments, departmentsLoading, departmentsError, positions, groups, onChange }: { form: UserForm; positions: Position[]; departments: Department[]; departmentsLoading: boolean; departmentsError?: string | null | undefined; groups: Array<{ id: string; name: string }>; onChange: Change }) {
  const { t } = useTranslation();
  const chosen = form.groupIds ?? [];
  const toggle = (id: string) => onChange({ ...form, groupIds: chosen.includes(id) ? chosen.filter((item) => item !== id) : [...chosen, id] });
  return <>
    <div className="lr-fgrid">
      <Fld id="user-department" label={t('admin.users.fieldDepartment', 'Department')}>
        <select className="lr-input" id="user-department" disabled={departmentsLoading || Boolean(departmentsError)} value={form.departmentId ?? ''} onChange={(e) => onChange({ ...form, departmentId: e.target.value })}>
          <option value="">{t('admin.users.noDepartmentOption', '— No department —')}</option>
          {departments.map((department) => <option key={department.id} value={department.id}>{department.parentId ? '— ' : ''}{department.name}</option>)}
        </select>
        {departmentsLoading && <p role="status">{t('admin.users.departmentsLoading', 'Loading departments…')}</p>}
        {departmentsError && <p role="alert">{departmentsError}</p>}
      </Fld>
      <PositionField form={form} onChange={onChange} positions={positions} />
    </div>
    {groups.length > 0 && <div className="lr-field"><span>{t('people.user.groups')}</span>
      <div className="chips" role="group" aria-label={t('people.user.groups')}>{groups.map((group) => <button aria-pressed={chosen.includes(group.id)} className={chosen.includes(group.id) ? 'on' : undefined} key={group.id} onClick={() => toggle(group.id)} type="button">{group.name}</button>)}</div>
    </div>}
  </>;
}

/** What the reference window does not have: the patronymic, the shift, language and time zone, and the other ways a new person gets in. */
function MoreFields({ form, mode, errors, onChange, field }: { form: UserForm; mode: UserFormMode; errors: FormValidationErrors<UserFormField>; onChange: Change; field: Field }) {
  const { t } = useTranslation();
  const text = (name: 'middleName' | 'shift' | 'locale' | 'timezone', id: string, label: string, required = false) => <Fld id={id} label={label}><input className="lr-input" id={id} required={required} value={form[name]} onChange={(e) => onChange({ ...form, [name]: e.target.value })} /></Fld>;
  return <>
    <div className="lr-fgrid">
      {text('middleName', 'user-middleName', t('admin.users.fieldMiddleName', 'Middle name'))}
      {mode === 'edit' && <>
        {text('shift', 'user-shift', t('admin.users.fieldShift', 'Shift'))}
        {text('locale', 'user-locale', t('admin.users.fieldLocale', 'Locale'), true)}
        {text('timezone', 'user-timezone', t('admin.users.fieldTimezone', 'Timezone'), true)}
      </>}
    </div>
    {mode === 'edit' && isNoEmail(form.email) && <p>{t('identity.admin.noEmailHint')}</p>}
    {mode === 'create' && <label className="ufm-chk"><input checked={Boolean(form.noEmail)} onChange={(e) => onChange({ ...form, noEmail: e.target.checked, noEmailAccess: form.noEmailAccess ?? 'identity', password: '', temporaryPassword: false })} type="checkbox" /> {t('identity.admin.noEmail')}</label>}
    {mode === 'create' && form.noEmail && <Fld id="user-no-email-access" label={t('identity.admin.access')} hint={t('identity.admin.noEmailHint')}>
      <select className="lr-input" id="user-no-email-access" value={form.noEmailAccess ?? 'identity'} onChange={(e) => onChange({ ...form, noEmailAccess: e.target.value as 'identity' | 'temporary' })}>
        <option value="identity">{t('identity.admin.accessIdentity')}</option>
        <option value="temporary">{t('identity.admin.accessTemporary')}</option>
      </select>
    </Fld>}
    {mode === 'create' && !form.noEmail && <>
      <Fld error={errors.password} hint={t('admin.users.passwordInviteHint', 'Leave empty: the user will get an email invitation and set their own password.')} id="user-password" label={t('admin.users.fieldPasswordOptional', 'Password (optional)')}><PasswordInput className="lr-input" id="user-password" disabled={Boolean(form.temporaryPassword)} autoComplete="new-password" {...invalid('user-password', errors.password)} value={form.password} onChange={(e) => field('password', e.target.value)} /></Fld>
      <label className="ufm-chk"><input checked={Boolean(form.temporaryPassword)} onChange={(e) => onChange({ ...form, password: e.target.checked ? '' : form.password, temporaryPassword: e.target.checked })} type="checkbox" /> {t('security.accessTemporary')}</label>
    </>}
  </>;
}

export function AdminUserForm({ more = false, fields = [], departments = [], departmentsLoading = false, departmentsError, positions = [], groups = [], form, mode, errors, message, onChange, onErrorsChange, onSubmit }: Props) {
  const { t } = useTranslation();
  const field: Field = (name, value) => {
    onChange({ ...form, [name]: value });
    onErrorsChange(clearFieldError(errors, name));
  };
  const hasMailbox = !(form.noEmail && mode === 'create') && !(mode === 'edit' && isNoEmail(form.email));
  // Editing shows everything; creating opens the rest on demand, and by itself when something there needs attention.
  const showMore = mode === 'edit' || more || Boolean(errors.password || form.noEmail || form.password) || fields.some((item) => item.required);
  return <form className="ufm" id="admin-user-form" onSubmit={onSubmit}>
    <h4 className="sec">{t('admin.users.groupMain', 'Main')}</h4>
    <MainFields errors={errors} field={field} form={form} hasMailbox={hasMailbox} onChange={onChange} />
    <h4 className="sec">{t('people.user.sectionRole')}</h4>
    <RoleCards form={form} mode={mode} onChange={onChange} />
    <StatusOrInvite form={form} mode={mode} onChange={onChange} />
    <h4 className="sec">{t('admin.users.groupWork', 'Work')}</h4>
    <WorkFields positions={positions} departments={departments} departmentsError={departmentsError} departmentsLoading={departmentsLoading} form={form} groups={groups} onChange={onChange} />
    {showMore && <>
      <h4 className="sec">{t('people.user.sectionMore')}</h4>
      <MoreFields errors={errors} field={field} form={form} mode={mode} onChange={onChange} />
      {fields.length > 0 && <fieldset className="admin-form__group">
        <legend>{t('userFields.formSection')}</legend>
        <CustomFieldInputs fields={fields} values={form.customFields ?? {}} idPrefix="user-field" onChange={(key, value) => onChange({ ...form, customFields: { ...form.customFields, [key]: value } })} />
      </fieldset>}
    </>}
    {message && <p className="admin-form__error" role="alert">{message}</p>}
  </form>;
}
