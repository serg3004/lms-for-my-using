import { ActivationQrSheet } from './ActivationQrSheet.js';
import { BadgeSheet } from './BadgeSheet.js';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { listDepartments } from '../../shared/api/departments.js';
import { listPositions } from '../../shared/api/positions.js';
import type { UserFieldView } from '../../shared/api/userFields.js';
import type { FormValidationErrors } from '../../shared/formValidation.js';
import { Button } from '../../shared/ui.js';
import { WindowFrame } from '../../shared/windowFrame.js';
import { AdminUserForm } from './AdminUserForm.js';
import { useUserFilterOptions } from './useUserFilterOptions.js';
import type { UserForm, UserFormField, UserFormMode } from './model.js';

type Props = {
  activationQrUserId?: string | undefined;
  /** PR 506: an active person who may carry a badge (ordinary roles); the sheet issues, revokes and resets the PIN. */
  badgeUserId?: string | undefined;
  fields?: UserFieldView[];
  open: boolean; mode: UserFormMode; form: UserForm; errors: FormValidationErrors<UserFormField>;
  message: string | null; isSaving: boolean; onChange: (form: UserForm) => void;
  onErrorsChange: (errors: FormValidationErrors<UserFormField>) => void; onSubmit: (event: FormEvent) => void; onClose: () => void;
};

/** Stage 28.9: the positions of the catalog; a role that may not read it types the position as text. */
function usePositionOptions(open: boolean) {
  const [positions, setPositions] = useState<Array<{ id: string; title: string }>>([]);
  useEffect(() => {
    if (!open) return undefined;
    let active = true;
    void listPositions({ status: 'active', pageSize: 200 })
      .then((result) => { if (active) setPositions(result.items); })
      .catch(() => { if (active) setPositions([]); });
    return () => { active = false; };
  }, [open]);
  return positions;
}

export function AdminUserDialog(props: Props) {
  const { t } = useTranslation();
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    if (!props.open) return;
    returnFocusRef.current = document.activeElement as HTMLElement | null;
    setMore(false);
  }, [props.open]);

  const [departments, setDepartments] = useState<Array<{ id: string; name: string; parentId?: string | null }>>([]);
  const [departmentsLoading, setDepartmentsLoading] = useState(false);
  const [departmentsError, setDepartmentsError] = useState<string | null>(null);
  const groups = useUserFilterOptions(props.open).groups;
  useEffect(() => {
    if (!props.open) return;
    let active = true;
    setDepartments([]);
    setDepartmentsLoading(true);
    setDepartmentsError(null);
    void (async () => {
      const items: Array<{ id: string; name: string; parentId?: string | null }> = [];
      for (let page = 1; ; page++) {
        const result = await listDepartments({ page, pageSize: 200, status: 'active' });
        if (!active) return;
        items.push(...result.items);
        if (items.length >= result.total || result.items.length === 0) break;
      }
      if (active) setDepartments(items);
    })().catch(() => {
      if (active) setDepartmentsError(t('admin.users.departmentsLoadError', 'Unable to load departments. Close and reopen the dialog to retry.'));
    }).finally(() => { if (active) setDepartmentsLoading(false); });
    return () => { active = false; };
  }, [props.open, t]);

  const positions = usePositionOptions(props.open);

  function close() {
    props.onClose();
    requestAnimationFrame(() => returnFocusRef.current?.focus());
  }
  const title = props.mode === 'create' ? t('people.user.createTitle') : t('people.user.editTitle');
  return <WindowFrame
    footer={<>
      {props.mode === 'create' && <><Button aria-expanded={more} onClick={() => setMore(!more)} type="button" variant="ghost">{t('people.user.more')}</Button><span className="lr-sp" /></>}
      <Button onClick={close} type="button" variant="secondary">{t('admin.users.cancel', 'Cancel')}</Button>
      <Button disabled={props.isSaving} form="admin-user-form" type="submit">{props.isSaving ? t('admin.users.saving', 'Saving...') : props.mode === 'create' ? t('people.user.add') : t('admin.users.save', 'Save')}</Button>
    </>}
    onClose={close}
    open={props.open}
    title={title}
    wide
  >
    {props.open && props.activationQrUserId ? <ActivationQrSheet key={props.activationQrUserId} userIds={[props.activationQrUserId]} canRevoke /> : null}
    {props.open && props.badgeUserId ? <BadgeSheet key={props.badgeUserId} userIds={[props.badgeUserId]} single /> : null}
    <AdminUserForm positions={positions} more={more} fields={props.fields ?? []} departments={departments} departmentsLoading={departmentsLoading} departmentsError={departmentsError} groups={groups ?? undefined} form={props.form} mode={props.mode} errors={props.errors} message={props.message} isSaving={props.isSaving} onChange={props.onChange} onErrorsChange={props.onErrorsChange} onSubmit={props.onSubmit} />
  </WindowFrame>;
}
