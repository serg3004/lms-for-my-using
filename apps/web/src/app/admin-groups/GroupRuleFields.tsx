import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { listDepartments } from '../../shared/api/departments.js';
import { previewGroupRule, type GroupRule } from '../../shared/api/org-structure-admin.js';
import { listPositions } from '../../shared/api/positions.js';
import { FormField } from '../../shared/adminPage.js';

export type GroupRuleForm = { dynamic: boolean; departmentId: string; positionId: string; role: string; hiredWithinDays: string };

export const EMPTY_RULE_FORM: GroupRuleForm = { dynamic: false, departmentId: '', positionId: '', role: '', hiredWithinDays: '' };

export function ruleFormFromGroup(group: { isDynamic?: boolean; rule?: GroupRule | null }): GroupRuleForm {
  const rule = group.rule ?? {};
  return {
    dynamic: Boolean(group.isDynamic),
    departmentId: rule.departmentId ?? '',
    positionId: rule.positionId ?? '',
    role: rule.role ?? '',
    hiredWithinDays: rule.hiredWithinDays ? String(rule.hiredWithinDays) : '',
  };
}

/** The rule the form describes; empty fields mean "any". */
export function ruleFromForm(form: GroupRuleForm): GroupRule {
  return {
    ...(form.departmentId ? { departmentId: form.departmentId } : {}),
    ...(form.positionId ? { positionId: form.positionId } : {}),
    ...(form.role ? { role: form.role as NonNullable<GroupRule['role']> } : {}),
    ...(form.hiredWithinDays ? { hiredWithinDays: Number(form.hiredWithinDays) } : {}),
  };
}

type Option = { id: string; name: string };

/** Stage 27.8: "collect people automatically" switch with the rule fields and a live count of who fits now. */
export function GroupRuleFields({ idPrefix, form, onChange }: { idPrefix: string; form: GroupRuleForm; onChange: (next: GroupRuleForm) => void }) {
  const { t } = useTranslation();
  const [departments, setDepartments] = useState<Option[]>([]);
  const [positions, setPositions] = useState<Option[]>([]);
  const [count, setCount] = useState<number | null>(null);
  const rule = JSON.stringify(ruleFromForm(form));

  useEffect(() => {
    if (!form.dynamic || departments.length || positions.length) return;
    void Promise.all([listDepartments({ pageSize: 100, status: 'active' }), listPositions({ pageSize: 100, status: 'active' })])
      .then(([deps, poss]) => {
        setDepartments(deps.items.map((item) => ({ id: item.id, name: item.name })));
        setPositions(poss.items.map((item) => ({ id: item.id, name: item.title })));
      })
      .catch(() => undefined);
  }, [form.dynamic, departments.length, positions.length]);

  useEffect(() => {
    if (!form.dynamic) return;
    let active = true;
    setCount(null);
    void previewGroupRule(JSON.parse(rule) as GroupRule).then((result) => { if (active) setCount(result.count); }).catch(() => undefined);
    return () => { active = false; };
  }, [form.dynamic, rule]);

  const set = (patch: Partial<GroupRuleForm>) => onChange({ ...form, ...patch });

  return (
    <>
      <label className="admin-checkbox-field">
        <input type="checkbox" checked={form.dynamic} onChange={(event) => set({ dynamic: event.target.checked })} />
        <span>
          <strong>{t('admin.groupRule.auto', 'Collect people automatically')}</strong>
          <small>{t('admin.groupRule.autoHint', 'People join the group and leave it by themselves, following the rule.')}</small>
        </span>
      </label>
      {form.dynamic ? (
        <div className="admin-group-rule">
          <FormField id={`${idPrefix}-rule-department`} label={t('admin.groupRule.department', 'Department (with its sub-departments)')}>
            <select id={`${idPrefix}-rule-department`} value={form.departmentId} onChange={(event) => set({ departmentId: event.target.value })}>
              <option value="">{t('admin.groupRule.any', 'Any')}</option>
              {departments.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </FormField>
          <FormField id={`${idPrefix}-rule-position`} label={t('admin.groupRule.position', 'Position')}>
            <select id={`${idPrefix}-rule-position`} value={form.positionId} onChange={(event) => set({ positionId: event.target.value })}>
              <option value="">{t('admin.groupRule.any', 'Any')}</option>
              {positions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </FormField>
          <FormField id={`${idPrefix}-rule-role`} label={t('admin.groupRule.role', 'Role')}>
            <select id={`${idPrefix}-rule-role`} value={form.role} onChange={(event) => set({ role: event.target.value })}>
              <option value="">{t('admin.groupRule.any', 'Any')}</option>
              {(['learner', 'instructor', 'mentor', 'manager', 'admin'] as const).map((role) => (
                <option key={role} value={role}>{t(`admin.roles.options.${role}`, role)}</option>
              ))}
            </select>
          </FormField>
          <FormField id={`${idPrefix}-rule-hired`} label={t('admin.groupRule.hired', 'Joined')}>
            <select id={`${idPrefix}-rule-hired`} value={form.hiredWithinDays} onChange={(event) => set({ hiredWithinDays: event.target.value })}>
              <option value="">{t('admin.groupRule.anyTime', 'Any time')}</option>
              {['7', '30', '90', '365'].map((days) => <option key={days} value={days}>{t('admin.groupRule.lastDays', 'Last {{days}} days', { days })}</option>)}
            </select>
          </FormField>
          <p className="admin-group-rule__count" aria-live="polite">
            {count === null ? t('admin.groupRule.counting', 'Counting…') : t('admin.groupRule.fits', '{{people}} people fit now', { people: count })}
          </p>
        </div>
      ) : null}
    </>
  );
}
