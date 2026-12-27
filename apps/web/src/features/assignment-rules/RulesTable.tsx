import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';

import type { AssignmentRule } from '../../shared/api/assignment-rules.js';
import { LineIcon } from '../../shared/lineIcons.js';

/** «должность «Кассир», роль «Сотрудник»», or everyone. */
function whom(t: TFunction, rule: AssignmentRule): string {
  return [
    rule.departmentName ? t('org.groups.ruleDepartment', { name: rule.departmentName }) : '',
    rule.positionTitle ? t('org.groups.rulePosition', { name: rule.positionTitle }) : '',
    rule.role ? t('org.groups.ruleRole', { name: t(`org.role.${rule.role}`) }) : '',
  ].filter(Boolean).join(', ') || t('org.groups.ruleAll');
}

type Props = { rules: AssignmentRule[]; busy: boolean; onToggle: (rule: AssignmentRule) => void; onEdit: (rule: AssignmentRule) => void; onDelete: (rule: AssignmentRule) => void };

export function RulesTable({ rules, busy, onToggle, onEdit, onDelete }: Props) {
  const { t } = useTranslation();
  return (
    <div aria-label={t('admin.assignmentRules.listTitle', 'Rules')} className="admin-table-wrap hd-card og-rules" role="region" tabIndex={0}>
      <table className="rp-table">
        <thead>
          <tr>
            <th scope="col">{t('org.rules.rule')}</th><th scope="col">{t('org.rules.when')}</th><th scope="col">{t('org.rules.whom')}</th>
            <th scope="col">{t('org.rules.courses')}</th><th scope="col">{t('org.rules.term')}</th><th scope="col">{t('org.rules.on')}</th><th aria-label={t('org.rules.actions')} scope="col" />
          </tr>
        </thead>
        <tbody>
          {rules.map((rule) => (
            <tr key={rule.id}>
              <th scope="row">
                {rule.name}
                {rule.unassign ? <small>{t('org.rules.removesOld')}</small> : null}
                {rule.reached > 0 ? <small>{t('admin.assignmentRules.reached', 'Reached: {{people}}', { people: rule.reached })}</small> : null}
              </th>
              <td>{t(`admin.assignmentRules.triggers.${rule.trigger}`, rule.trigger)}</td>
              <td>{whom(t, rule)}</td>
              <td>{rule.courses.map((course) => course.title).join(', ')}</td>
              <td>{t('org.rules.days', { days: rule.dueDays })}</td>
              <td><input aria-label={t('org.rules.enabledOf', { name: rule.name })} checked={rule.enabled} className="admin-switch" disabled={busy} onChange={() => onToggle(rule)} role="switch" type="checkbox" /></td>
              <td className="og-rules__actions">
                <button aria-label={t('org.rules.editOf', { name: rule.name })} className="ds-button ds-button--secondary ds-button--sm" onClick={() => onEdit(rule)} type="button"><LineIcon name="pen" size={16} /></button>
                <button aria-label={t('org.rules.deleteOf', { name: rule.name })} className="ds-button ds-button--secondary ds-button--sm" disabled={busy} onClick={() => onDelete(rule)} type="button"><LineIcon name="trash" size={16} /></button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
