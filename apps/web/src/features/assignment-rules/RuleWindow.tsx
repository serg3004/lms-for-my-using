import { useEffect, useState, type FormEvent } from 'react';
import { Trans, useTranslation } from 'react-i18next';

import { previewAssignmentRule, type AssignmentRuleDraft, type RuleRole, type RuleTrigger } from '../../shared/api/assignment-rules.js';
import { SettingsToggle } from '../../shared/settingsParts.js';
import { Button } from '../../shared/ui.js';
import { WindowFrame } from '../../shared/windowFrame.js';
import { isDraftReady } from './draft.js';

const ROLES: readonly RuleRole[] = ['learner', 'instructor', 'mentor', 'manager', 'admin'];
const TRIGGERS: readonly RuleTrigger[] = ['join', 'move', 'any'];

export type Draft = AssignmentRuleDraft & { id?: string };
export type RuleLists = { courses: { id: string; title: string }[]; departments: { id: string; name: string }[]; positions: { id: string; title: string }[] };

/** How many active people fit the conditions of the rule right now. */
function useFitting(draft: Draft) {
  const condition = JSON.stringify({ departmentId: draft.departmentId, positionId: draft.positionId, role: draft.role });
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    let active = true;
    setCount(null);
    void previewAssignmentRule(JSON.parse(condition) as { departmentId: string | null; positionId: string | null; role: RuleRole | null })
      .then((result) => { if (active) setCount(result.count); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [condition]);
  return count;
}

function Conditions({ draft, lists, change }: { draft: Draft; lists: RuleLists; change: (next: Partial<Draft>) => void }) {
  const { t } = useTranslation();
  return (
    <div className="og-grid og-grid--two">
      <label className="og-field og-lbl">{t('admin.assignmentRules.fieldTrigger', 'When it fires')}
        <select onChange={(event) => change({ trigger: event.target.value as RuleTrigger })} value={draft.trigger}>
          {TRIGGERS.map((trigger) => <option key={trigger} value={trigger}>{t(`admin.assignmentRules.triggers.${trigger}`, trigger)}</option>)}
        </select>
      </label>
      <label className="og-field og-lbl">{t('admin.assignmentRules.fieldDue', 'Days to finish')}
        <input max={365} min={1} onChange={(event) => change({ dueDays: Number(event.target.value) })} type="number" value={draft.dueDays || ''} />
      </label>
      <label className="og-field og-lbl">{t('org.rules.department')}
        <select onChange={(event) => change({ departmentId: event.target.value || null })} value={draft.departmentId ?? ''}>
          <option value="">{t('admin.groupRule.any', 'Any')}</option>
          {lists.departments.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>
      <label className="og-field og-lbl">{t('admin.groupRule.position', 'Position')}
        <select onChange={(event) => change({ positionId: event.target.value || null })} value={draft.positionId ?? ''}>
          <option value="">{t('org.rules.anyF')}</option>
          {lists.positions.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
        </select>
      </label>
      <label className="og-field og-lbl">{t('admin.groupRule.role', 'Role')}
        <select onChange={(event) => change({ role: (event.target.value || null) as RuleRole | null })} value={draft.role ?? ''}>
          <option value="">{t('org.rules.anyF')}</option>
          {ROLES.map((role) => <option key={role} value={role}>{t(`org.role.${role}`)}</option>)}
        </select>
      </label>
    </div>
  );
}

/** «Новое правило»: when it fires, for whom and which courses it gives. */
export function RuleWindow({ initial, lists, onClose, onSave }: { initial: Draft; lists: RuleLists; onClose: () => void; onSave: (draft: Draft) => void }) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(initial);
  const [problem, setProblem] = useState(false);
  const count = useFitting(draft);
  const change = (next: Partial<Draft>) => { setProblem(false); setDraft((current) => ({ ...current, ...next })); };

  function save(event: FormEvent) {
    event.preventDefault();
    if (!isDraftReady(draft)) { setProblem(true); return; }
    onSave({ ...draft, name: draft.name.trim() });
  }

  return (
    <WindowFrame
      footer={<>
        <Button onClick={onClose} type="button" variant="secondary">{t('common.cancel', 'Cancel')}</Button>
        <Button form="assignment-rule" type="submit">{t('org.card.save')}</Button>
      </>}
      onClose={onClose}
      open
      title={initial.id ? t('admin.assignmentRules.edit', 'Edit rule') : t('admin.assignmentRules.add', 'New rule')}
      wide
    >
      <form className="og-body og-flow" id="assignment-rule" noValidate onSubmit={save} style={{ padding: 0 }}>
        <label className="og-field">{t('org.card.name')}<input maxLength={160} onChange={(event) => change({ name: event.target.value })} placeholder={t('org.rules.namePlaceholder')} value={draft.name} /></label>
        <Conditions change={change} draft={draft} lists={lists} />
        <SettingsToggle
          checked={draft.unassign}
          hint={t('admin.assignmentRules.unassignHint', 'If the person no longer fits, their unfinished courses of this rule are cancelled.')}
          id="assignment-rule-unassign"
          label={t('admin.assignmentRules.unassign', 'Cancel earlier courses of the rule after a move')}
          onChange={(unassign) => change({ unassign })}
        />
        <h3 className="og-sub">{t('admin.assignmentRules.coursesLegend', 'Courses to assign')}</h3>
        <div className="og-list">
          {lists.courses.map((course) => (
            <label className="og-check" key={course.id}>
              <input checked={draft.courseIds.includes(course.id)} onChange={(event) => change({ courseIds: event.target.checked ? [...draft.courseIds, course.id] : draft.courseIds.filter((id) => id !== course.id) })} type="checkbox" />
              <span>{course.title}</span>
            </label>
          ))}
        </div>
        <p aria-live="polite" className="og-msg">{count === null ? t('admin.groupRule.counting', 'Counting…') : <Trans components={{ b: <b /> }} i18nKey="org.rules.fits" values={{ people: count }} />}</p>
        {problem ? <p className="rp-note rp-note--error" role="alert">{t('org.rules.incomplete')}</p> : null}
      </form>
    </WindowFrame>
  );
}
