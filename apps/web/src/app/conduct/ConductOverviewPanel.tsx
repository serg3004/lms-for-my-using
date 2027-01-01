import { useId } from 'react';
import { Button, ProgressBar } from '../../shared/ui.js';
import { ChecklistConductOverview } from '../ChecklistConductOverview.js';
import { COLORS } from './colors.js';
import type { ConductView } from './conductView.js';

/** The progress bar, the «sheet overview» switch and the overview itself. */
export function ConductOverviewPanel({ v }: { v: ConductView }) {
  const { t, checklist, steps, current, contextComplete, items } = v;
  const id = useId();
  const locked = v.status.navigationLocked;
  const title = t('checklistSessions.conduct.overview', 'Sheet overview');
  const waiting = current.isContextStep && !contextComplete;
  return <>
    <div style={{ margin: '16px 0' }}>
      <ProgressBar value={v.completedRequired} max={v.requiredCount || 1}
        label={t('checklistSessions.conduct.progress', '{{completed}} / {{total}} required', { completed: v.completedRequired, total: v.requiredCount })} />
    </div>
    <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
      <Button type="button" variant="secondary" disabled={locked} aria-expanded={steps.overviewOpen} aria-controls={id} onClick={() => steps.setOverviewOpen((open) => !open)} style={{ minHeight: 44 }}>
        {title}
      </Button>
      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minHeight: 44, fontSize: 13 }}>
        <input type="checkbox" className="admin-switch" style={{ minHeight: 19, padding: 0, borderColor: COLORS.muted }} checked={steps.hideAnswered} disabled={locked} onChange={(event) => steps.setHideAnswered(event.target.checked)} />
        {t('checklistSessions.conduct.hideAnswered', 'Hide answered')}
      </label>
    </div>
    <section id={id} hidden={!steps.overviewOpen} aria-label={title}>
      <p role="status" style={{ fontSize: 13 }}>{t('checklistSessions.conduct.overviewProgress', '{{completed}} of {{total}} addressed', { completed: items.length - v.unanswered.length, total: items.length })}</p>
      {waiting && <p style={{ fontSize: 13, color: COLORS.muted }}>{t('checklistSessions.conduct.completeContextFirst', 'Complete the required general information before moving to a criterion.')}</p>}
      {steps.overviewOpen && <ChecklistConductOverview criteria={v.criteria} groups={checklist.itemGroups ?? []} showNumbering={checklist.showNumbering} hideAnswered={steps.hideAnswered} currentItemIndex={current.itemIndex} disabled={locked || waiting} onSelect={(index) => void v.navigateToStep(v.stepOf(index))} t={t} />}
      <Button type="button" variant="secondary" disabled={locked} onClick={steps.returnToStep} style={{ minHeight: 44, marginTop: 12 }}>
        {t('checklistSessions.conduct.returnToStep', 'Return to current step')}
      </Button>
    </section>
  </>;
}
