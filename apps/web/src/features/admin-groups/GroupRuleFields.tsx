import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { listDepartments } from '../../shared/api/departments.js';
import { previewGroupRule, type GroupRule } from '../../shared/api/org-structure-admin.js';
import { listPositions } from '../../shared/api/positions.js';
import { SettingsToggle } from '../../shared/settingsParts.js';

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
      <SettingsToggle
        checked={form.dynamic}
        hint={t('admin.groupRule.autoHint', 'People join the group and leave it by themselves, following the rule.')}
        id={`${idPrefix}-rule-auto`}
        label={t('admin.groupRule.auto', 'Collect people automatically')}
        onChange={(dynamic) => set({ dynamic })}
      />
      {form.dynamic ? (
        <div className="og-grid og-grid--two">
          <label className="og-field og-lbl">{t('admin.groupRule.department', 'Department (with its sub-departments)')}
            <select id={`${idPrefix}-rule-department`} value={form.departmentId} onChange={(event) => set({ departmentId: event.target.value })}>
              <option value="">{t('admin.groupRule.any', 'Any')}</option>
              {departments.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
          <label className="og-field og-lbl">{t('admin.groupRule.position', 'Position')}
            <select id={`${idPrefix}-rule-position`} value={form.positionId} onChange={(event) => set({ positionId: event.target.value })}>
              <option value="">{t('org.rules.anyF')}</option>
              {positions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
          <label className="og-field og-lbl">{t('admin.groupRule.role', 'Role')}
            <select id={`${idPrefix}-rule-role`} value={form.role} onChange={(event) => set({ role: event.target.value })}>
              <option value="">{t('org.rules.anyF')}</option>
              {(['learner', 'instructor', 'mentor', 'manager', 'admin'] as const).map((role) => (
                <option key={role} value={role}>{t(`admin.roles.options.${role}`, role)}</option>
              ))}
            </select>
          </label>
          <label className="og-field og-lbl">{t('admin.groupRule.hired', 'Joined')}
            <select id={`${idPrefix}-rule-hired`} value={form.hiredWithinDays} onChange={(event) => set({ hiredWithinDays: event.target.value })}>
              <option value="">{t('admin.groupRule.anyTime', 'Any time')}</option>
              {['7', '30', '90', '365'].map((days) => <option key={days} value={days}>{t('admin.groupRule.lastDays', 'Last {{days}} days', { days })}</option>)}
            </select>
          </label>
          <p className="og-muted og-full" aria-live="polite">
            {count === null ? t('admin.groupRule.counting', 'Counting…') : t('admin.groupRule.fits', '{{people}} people fit now', { people: count })}
          </p>
        </div>
      ) : null}
    </>
  );
}
