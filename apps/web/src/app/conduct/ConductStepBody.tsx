import { ContextFields } from '../../features/checklist-conduct/ChecklistConductFields.js';
import { AppearanceBlock } from '../../shared/AppearanceBlock.js';
import { COLORS } from './colors.js';
import { ConductCriterion } from './ConductCriterion.js';
import { ConductFeedback } from './ConductFeedback.js';
import type { ConductView } from './conductView.js';

function stepTitle({ t, current, checklist, items }: ConductView) {
  if (current.isContextStep) return t('checklistSessions.conduct.contextTitle', 'General information');
  if (current.isFeedbackStep) return t('checklistSessions.conduct.feedbackTitle', 'Structured feedback');
  if (checklist.showNumbering === false) return t('checklistSessions.conduct.criterion', 'Criterion');
  return t('checklistSessions.conduct.criterionOf', 'Criterion {{index}} / {{total}}', { index: current.itemIndex + 1, total: items.length });
}

/** The heading of the step and what is filled in on it. */
export function ConductStepBody({ v }: { v: ConductView }) {
  const { drafts, current, t } = v;
  return <>
    <p ref={v.steps.stepHeading} tabIndex={-1} style={{ fontSize: 12.5, color: COLORS.muted, fontWeight: 600, margin: '0 0 8px' }}>
      {stepTitle(v)}
    </p>
    {current.isContextStep ? (
      <AppearanceBlock appearance={v.checklist.appearance} kind="info">
        <ContextFields fields={v.contextFields} values={drafts.context} disabled={v.status.busy}
          onChange={(fieldId, value) => drafts.setContext((previous) => ({ ...previous, [fieldId]: value }))} t={t} />
      </AppearanceBlock>
    ) : current.isFeedbackStep ? <ConductFeedback v={v} editable={!v.status.busy} /> : <ConductCriterion v={v} />}
  </>;
}
