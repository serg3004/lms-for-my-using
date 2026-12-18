import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AdminPageLayout, AdminSectionCard, FormField, OrgStructurePageHeader, type AdminNavItem } from '../shared/adminPage.js';
import {
  deleteAssignmentRule,
  getAssignmentRules,
  previewAssignmentRule,
  runAssignmentRules,
  saveAssignmentRule,
  type AssignmentRule,
  type AssignmentRuleDraft,
  type RuleRole,
  type RuleTrigger,
} from '../shared/api/assignment-rules.js';
import { listCourses } from '../shared/api/courses.js';
import { listDepartments } from '../shared/api/departments.js';
import { listPositions } from '../shared/api/positions.js';
import { Button, EmptyState, PageState } from '../shared/ui.js';
import { useAsyncData } from '../shared/useAsyncData.js';

const ROLES: readonly RuleRole[] = ['learner', 'instructor', 'mentor', 'manager', 'admin'];
const TRIGGERS: readonly RuleTrigger[] = ['join', 'move', 'any'];

type Draft = AssignmentRuleDraft & { id?: string };

function emptyDraft(): Draft {
  return { name: '', trigger: 'join', departmentId: null, positionId: null, role: null, dueDays: 14, unassign: false, enabled: true, courseIds: [] };
}

/** A draft is only sent when it has a name and at least one course. */
export function isDraftReady(draft: Pick<Draft, 'name' | 'courseIds' | 'dueDays'>): boolean {
  return draft.name.trim().length > 0 && draft.courseIds.length > 0 && Number.isInteger(draft.dueDays) && draft.dueDays >= 1 && draft.dueDays <= 365;
}

/** Stage 27.9: courses that assign themselves to a new employee or on a move, and the log of what they did. */
export function AdminAssignmentRulesPage() {
  const { t } = useTranslation();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [editing, setEditing] = useState<Draft | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [count, setCount] = useState<number | null>(null);

  const { state, reload } = useAsyncData(
    async () => {
      const [overview, courses, departments, positions] = await Promise.all([
        getAssignmentRules(),
        listCourses({ pageSize: 100 }),
        listDepartments({ pageSize: 100, status: 'active' }),
        listPositions({ pageSize: 100, status: 'active' }),
      ]);
      return { ...overview, courses: courses.items.filter((course) => course.status === 'published'), departments: departments.items, positions: positions.items };
    },
    [],
    {
      unauthenticated: t('admin.assignmentRules.sessionExpired', 'Your session expired. Sign in again.'),
      error: t('admin.assignmentRules.loadError', 'Unable to load the assignment rules.'),
    },
  );

  const condition = editing ? JSON.stringify({ departmentId: editing.departmentId, positionId: editing.positionId, role: editing.role }) : '';
  useEffect(() => {
    if (!condition) return;
    let active = true;
    setCount(null);
    void previewAssignmentRule(JSON.parse(condition) as { departmentId: string | null; positionId: string | null; role: RuleRole | null })
      .then((result) => { if (active) setCount(result.count); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [condition]);

  const navItems: AdminNavItem[] = [{ label: t('admin.assignmentRules.title', 'Auto-assignment'), href: '/admin/assignment-rules', isCurrent: true }];
  const triggerName = (trigger: string) => t(`admin.assignmentRules.triggers.${trigger}`, trigger);

  function open(rule?: AssignmentRule) {
    setEditing(rule
      ? { id: rule.id, name: rule.name, trigger: rule.trigger, departmentId: rule.departmentId, positionId: rule.positionId, role: rule.role, dueDays: rule.dueDays, unassign: rule.unassign, enabled: rule.enabled, courseIds: rule.courses.map((course) => course.id) }
      : emptyDraft());
    setMessage(null);
    dialogRef.current?.showModal();
  }

  async function run(action: () => Promise<unknown>, done?: string) {
    setBusy(true);
    setMessage(null);
    try {
      await action();
      await reload();
      if (done) setMessage(done);
    } catch {
      setMessage(t('admin.assignmentRules.saveError', 'The change was not saved. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  if (state.status === 'loading') return <main className="admin-state"><PageState title={t('admin.assignmentRules.title', 'Auto-assignment')} message={t('admin.assignmentRules.loading', 'Loading…')} variant="loading" /></main>;
  if (state.status !== 'loaded') return <main className="admin-state"><PageState title={t('admin.assignmentRules.title', 'Auto-assignment')} message={state.message} variant="error" /></main>;

  const { rules, runs, courses, departments, positions } = state.data;
  const whom = (rule: AssignmentRule) => {
    const parts = [
      rule.departmentName,
      rule.positionTitle,
      rule.role ? t(`admin.roles.options.${rule.role}`, rule.role) : null,
    ].filter(Boolean);
    return parts.length ? parts.join(' · ') : t('admin.assignmentRules.everyone', 'Everyone');
  };
  const when = (iso: string) => new Date(iso).toLocaleString();

  return (
    <AdminPageLayout brandLabel={t('admin.navLink', 'Admin')} sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')} navItems={navItems}>
      <OrgStructurePageHeader current="assignmentRules" />

      <AdminSectionCard
        title={t('admin.assignmentRules.listTitle', 'Rules')}
        subtitle={t('admin.assignmentRules.hint', 'A rule fires by itself when a person is added or moved. «Apply now» checks all active people. A course is never assigned twice.')}
        action={(
          <span className="admin-table-actions">
            <Button variant="secondary" type="button" disabled={busy || rules.length === 0} onClick={() => void run(async () => { const result = await runAssignmentRules(); setMessage(t('admin.assignmentRules.ran', 'Assigned {{assigned}}, cancelled {{removed}}.', { assigned: result.assigned, removed: result.removed })); })}>
              {t('admin.assignmentRules.runNow', 'Apply now')}
            </Button>
            <Button variant="primary" type="button" onClick={() => open()}>+ {t('admin.assignmentRules.add', 'New rule')}</Button>
          </span>
        )}
      >
        {message ? <p className="admin-form__hint" role="status">{message}</p> : null}
        {rules.length === 0 ? (
          <EmptyState title={t('admin.assignmentRules.empty', 'No rules yet.')} message={t('admin.assignmentRules.emptyHint', 'Create a rule and the training will be assigned by itself.')} />
        ) : (
          <ul className="admin-competency-list">
            {rules.map((rule) => (
              <li key={rule.id}>
                <strong>{rule.name}{rule.enabled ? '' : ` (${t('admin.assignmentRules.off', 'off')})`}</strong>
                <small>
                  {triggerName(rule.trigger)} · {whom(rule)} · {rule.courses.map((course) => course.title).join(', ')} · {t('admin.assignmentRules.dueInDays', '{{days}} days to finish', { days: rule.dueDays })}
                  {rule.unassign ? ` · ${t('admin.assignmentRules.unassignShort', 'cancels unfinished courses after a move')}` : ''}
                  {' · '}{t('admin.assignmentRules.reached', 'Reached: {{people}}', { people: rule.reached })}
                </small>
                <span className="admin-table-actions">
                  <button className="admin-btn admin-btn--sm admin-btn--secondary" type="button" disabled={busy} onClick={() => void run(() => saveAssignmentRule(rule.id, { enabled: !rule.enabled }))}>
                    {rule.enabled ? t('admin.assignmentRules.switchOff', 'Turn off') : t('admin.assignmentRules.switchOn', 'Turn on')}
                  </button>
                  <button className="admin-btn admin-btn--sm admin-btn--secondary" type="button" onClick={() => open(rule)}>{t('admin.groups.edit', 'Edit')}</button>
                  <button className="admin-btn admin-btn--sm admin-btn--secondary" type="button" disabled={busy} onClick={() => void run(() => deleteAssignmentRule(rule.id))}>{t('admin.groups.remove', 'Remove')}</button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </AdminSectionCard>

      <AdminSectionCard title={t('admin.assignmentRules.logTitle', 'Recent runs')} subtitle={t('admin.assignmentRules.logSubtitle', 'Every manual run and every automatic one that changed something.')}>
        {runs.length === 0 ? (
          <p className="admin-form__hint">{t('admin.assignmentRules.noRuns', 'Nothing has run yet.')}</p>
        ) : (
          <ul className="admin-competency-list">
            {runs.slice(0, 10).map((entry) => (
              <li key={entry.id}>
                <strong>{when(entry.createdAt)}</strong>
                <small>{t(`admin.assignmentRules.runKinds.${entry.trigger}`, entry.trigger)} · {t('admin.assignmentRules.runResult', 'Assigned {{assigned}}, cancelled {{removed}}.', { assigned: entry.assigned, removed: entry.removed })}</small>
              </li>
            ))}
          </ul>
        )}
      </AdminSectionCard>

      <dialog ref={dialogRef} className="admin-dialog" onClose={() => setEditing(null)}>
        <header className="admin-dialog__header">
          <h2>{editing?.id ? t('admin.assignmentRules.edit', 'Edit rule') : t('admin.assignmentRules.add', 'New rule')}</h2>
          <button className="admin-dialog__close" type="button" aria-label={t('admin.groups.close', 'Close')} onClick={() => dialogRef.current?.close()}>×</button>
        </header>
        {editing ? (
          <form
            className="admin-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (!isDraftReady(editing)) return;
              const { id, ...draft } = editing;
              dialogRef.current?.close();
              void run(() => saveAssignmentRule(id, { ...draft, name: draft.name.trim() }));
            }}
          >
            <FormField id="assignment-rule-name" label={t('admin.groups.fieldName', 'Name')} required>
              <input id="assignment-rule-name" value={editing.name} maxLength={160} onChange={(event) => setEditing({ ...editing, name: event.target.value })} />
            </FormField>
            <FormField id="assignment-rule-trigger" label={t('admin.assignmentRules.fieldTrigger', 'When it fires')}>
              <select id="assignment-rule-trigger" value={editing.trigger} onChange={(event) => setEditing({ ...editing, trigger: event.target.value as RuleTrigger })}>
                {TRIGGERS.map((trigger) => <option key={trigger} value={trigger}>{triggerName(trigger)}</option>)}
              </select>
            </FormField>
            <FormField id="assignment-rule-due" label={t('admin.assignmentRules.fieldDue', 'Days to finish')}>
              <input id="assignment-rule-due" type="number" min={1} max={365} value={editing.dueDays} onChange={(event) => setEditing({ ...editing, dueDays: Number(event.target.value) })} />
            </FormField>
            <FormField id="assignment-rule-department" label={t('admin.groupRule.department', 'Department (with its sub-departments)')}>
              <select id="assignment-rule-department" value={editing.departmentId ?? ''} onChange={(event) => setEditing({ ...editing, departmentId: event.target.value || null })}>
                <option value="">{t('admin.groupRule.any', 'Any')}</option>
                {departments.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </FormField>
            <FormField id="assignment-rule-position" label={t('admin.groupRule.position', 'Position')}>
              <select id="assignment-rule-position" value={editing.positionId ?? ''} onChange={(event) => setEditing({ ...editing, positionId: event.target.value || null })}>
                <option value="">{t('admin.groupRule.any', 'Any')}</option>
                {positions.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
              </select>
            </FormField>
            <FormField id="assignment-rule-role" label={t('admin.groupRule.role', 'Role')}>
              <select id="assignment-rule-role" value={editing.role ?? ''} onChange={(event) => setEditing({ ...editing, role: (event.target.value || null) as RuleRole | null })}>
                <option value="">{t('admin.groupRule.any', 'Any')}</option>
                {ROLES.map((role) => <option key={role} value={role}>{t(`admin.roles.options.${role}`, role)}</option>)}
              </select>
            </FormField>
            <label className="admin-checkbox-field">
              <input type="checkbox" checked={editing.unassign} onChange={(event) => setEditing({ ...editing, unassign: event.target.checked })} />
              <span>
                <strong>{t('admin.assignmentRules.unassign', 'Cancel earlier courses of the rule after a move')}</strong>
                <small>{t('admin.assignmentRules.unassignHint', 'If the person no longer fits, their unfinished courses of this rule are cancelled.')}</small>
              </span>
            </label>
            <fieldset className="admin-competency-courses">
              <legend>{t('admin.assignmentRules.coursesLegend', 'Courses to assign')}</legend>
              {courses.map((course) => (
                <label className="admin-checkbox-field" key={course.id}>
                  <input
                    type="checkbox"
                    checked={editing.courseIds.includes(course.id)}
                    onChange={(event) => setEditing({ ...editing, courseIds: event.target.checked ? [...editing.courseIds, course.id] : editing.courseIds.filter((id) => id !== course.id) })}
                  />
                  <span>{course.title}</span>
                </label>
              ))}
            </fieldset>
            <p className="admin-group-rule__count" aria-live="polite">
              {count === null ? t('admin.groupRule.counting', 'Counting…') : t('admin.groupRule.fits', '{{people}} people fit now', { people: count })}
            </p>
            <div className="admin-form__actions">
              <button className="admin-btn admin-btn--secondary" type="button" onClick={() => dialogRef.current?.close()}>{t('admin.groups.cancel', 'Cancel')}</button>
              <button className="admin-btn admin-btn--primary" type="submit" disabled={!isDraftReady(editing)}>{t('admin.groups.save', 'Save')}</button>
            </div>
          </form>
        ) : null}
      </dialog>
    </AdminPageLayout>
  );
}
