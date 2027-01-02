import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { RulesTable } from '../features/assignment-rules/RulesTable.js';
import { RuleWindow, type Draft, type RuleLists } from '../features/assignment-rules/RuleWindow.js';
import { AdminPageHeader, AdminPageLayout, type AdminNavItem } from '../shared/adminPage.js';
import { deleteAssignmentRule, getAssignmentRules, runAssignmentRules, saveAssignmentRule, type AssignmentRule } from '../shared/api/assignment-rules.js';
import { listCourses } from '../shared/api/courses.js';
import { listDepartments } from '../shared/api/departments.js';
import { listPositions } from '../shared/api/positions.js';
import { formatDate } from '../shared/formatDate.js';
import { useToast } from '../shared/learning.js';
import { LineIcon } from '../shared/lineIcons.js';
import { Button, PageState } from '../shared/ui.js';
import { useAsyncData } from '../shared/useAsyncData.js';

const RUNS_SHOWN = 10;

async function loadRules() {
  const [overview, courses, departments, positions] = await Promise.all([
    getAssignmentRules(),
    listCourses({ pageSize: 100 }),
    listDepartments({ pageSize: 100, status: 'active' }),
    listPositions({ pageSize: 100, status: 'active' }),
  ]);
  const lists: RuleLists = { courses: courses.items.filter((course) => course.status === 'published'), departments: departments.items, positions: positions.items };
  return { ...overview, lists };
}

function draftOf(rule: AssignmentRule | null): Draft {
  if (!rule) return { name: '', trigger: 'join', departmentId: null, positionId: null, role: null, dueDays: 14, unassign: false, enabled: true, courseIds: [] };
  const { id, name, trigger, departmentId, positionId, role, dueDays, unassign, enabled } = rule;
  return { id, name, trigger, departmentId, positionId, role, dueDays, unassign, enabled, courseIds: rule.courses.map((course) => course.id) };
}

function Runs({ runs }: { runs: Awaited<ReturnType<typeof loadRules>>['runs'] }) {
  const { t, i18n } = useTranslation();
  if (runs.length === 0) return null;
  return (
    <section className="hd-card">
      <header className="og-head"><div><h2>{t('admin.assignmentRules.logTitle', 'Recent runs')}</h2><small>{t('admin.assignmentRules.logSubtitle', 'Every manual run and every automatic one that changed something.')}</small></div></header>
      <ul className="og-people og-pad">
        {runs.slice(0, RUNS_SHOWN).map((entry) => (
          <li key={entry.id}>
            <div>
              <b>{formatDate(entry.createdAt, i18n.resolvedLanguage, { dateStyle: 'medium', timeStyle: 'short' })}</b>
              <small>{t(`admin.assignmentRules.runKinds.${entry.trigger}`, entry.trigger)} · {t('admin.assignmentRules.runResult', 'Assigned {{assigned}}, cancelled {{removed}}.', { assigned: entry.assigned, removed: entry.removed })}</small>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** One change at a time: it is sent, the list is read again, the result is said aloud. */
function useRuleActions(refresh: () => Promise<unknown>, toast: ReturnType<typeof useToast>) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<unknown>, done?: () => string) {
    setBusy(true);
    try {
      await action();
      await refresh();
      if (done) toast.show(done());
    } catch {
      toast.show(t('admin.assignmentRules.saveError', 'The change was not saved. Try again.'), 'error');
    } finally {
      setBusy(false);
    }
  }

  function applyNow() {
    let assigned = 0;
    let removed = 0;
    void run(async () => { ({ assigned, removed } = await runAssignmentRules()); }, () => t('admin.assignmentRules.ran', 'Assigned {{assigned}}, cancelled {{removed}}.', { assigned, removed }));
  }

  return { busy, run, applyNow };
}

function Content() {
  const { t } = useTranslation();
  const toast = useToast();
  const { state, refresh } = useAsyncData(loadRules, [], { unauthenticated: t('admin.assignmentRules.sessionExpired', 'Your session expired. Sign in again.'), error: t('admin.assignmentRules.loadError', 'Unable to load the assignment rules.') });
  const [editing, setEditing] = useState<Draft | null>(null);
  const { busy, run, applyNow } = useRuleActions(refresh, toast);
  const data = state.status === 'loaded' ? state.data : null;

  if (!data) {
    return <PageState message={state.status === 'loading' || state.status === 'loaded' ? t('admin.assignmentRules.loading', 'Loading…') : state.message} title={t('org.rules.title')} variant={state.status === 'loading' ? 'loading' : 'error'} />;
  }

  return (
    <>
      <AdminPageHeader
        eyebrow={t('org.pos.eyebrow')}
        primary={<>
          <Button disabled={busy || data.rules.length === 0} onClick={applyNow} type="button" variant="secondary"><LineIcon name="play" size={16} />{t('admin.assignmentRules.runNow', 'Apply now')}</Button>
          <Button onClick={() => setEditing(draftOf(null))} type="button"><LineIcon name="plus" size={16} />{t('admin.assignmentRules.add', 'New rule')}</Button>
        </>}
        subtitle={t('org.rules.lead')}
        title={t('org.rules.title')}
      />
      <div className="og-pos">
        <p className="og-hint"><LineIcon name="bot" size={16} /><span>{t('org.rules.hint')}</span></p>
        {data.rules.length === 0 ? <p className="og-empty">{t('admin.assignmentRules.empty', 'No rules yet.')}</p> : (
          <RulesTable
            busy={busy}
            onDelete={(rule) => { void run(() => deleteAssignmentRule(rule.id)); }}
            onEdit={(rule) => setEditing(draftOf(rule))}
            onToggle={(rule) => { void run(() => saveAssignmentRule(rule.id, { enabled: !rule.enabled })); }}
            rules={data.rules}
          />
        )}
        <Runs runs={data.runs} />
      </div>
      {editing ? (
        <RuleWindow
          initial={editing}
          lists={data.lists}
          onClose={() => setEditing(null)}
          onSave={({ id, ...draft }) => { setEditing(null); void run(() => saveAssignmentRule(id, draft), () => t('org.rules.saved')); }}
        />
      ) : null}
      {toast.node}
    </>
  );
}

/** Stage 27.9 and 28.8: courses that assign themselves to a new employee or on a move, and the log of what they did. */
export function AdminAssignmentRulesPage() {
  const { t } = useTranslation();
  const navItems: AdminNavItem[] = [{ label: t('admin.assignmentRules.title', 'Auto-assignment'), href: '/admin/assignment-rules', isCurrent: true }];
  return (
    <AdminPageLayout brandLabel={t('admin.navLink', 'Admin')} navItems={navItems} sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')}>
      <Content />
    </AdminPageLayout>
  );
}
