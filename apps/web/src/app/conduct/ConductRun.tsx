import { Button } from '../../shared/ui.js';
import { ConductSignature } from '../ConductSignature.js';
import { COLORS } from './colors.js';
import { ConductNav } from './ConductNav.js';
import { ConductOverviewPanel } from './ConductOverviewPanel.js';
import { ConductStepBody } from './ConductStepBody.js';
import type { ConductView } from './conductView.js';

const hint = { color: COLORS.muted, fontSize: 12.5, marginTop: 10 } as const;

function blockedReason({ t, feedback }: ConductView) {
  if (!feedback.saved) return t('checklistSessions.conduct.saveFeedback');
  if (feedback.custom && !feedback.filled) return t('feedbackBuilder.requiredFields');
  if (feedback.required && !feedback.filled) return t('checklistSessions.conduct.feedbackRequiredHint', 'Save the strengths and development areas before completing.');
  return t('checklistSessions.conduct.incompleteHint', 'All required criteria must be answered before completing.');
}

/** What the last step says before «Complete»: why it is closed and what is still unanswered. */
function LastStepNotes({ v }: { v: ConductView }) {
  const { t, unanswered } = v;
  return <>
    {!v.canComplete && <p style={hint}>{blockedReason(v)}</p>}
    {unanswered.length > 0 && <div style={{ marginTop: 12 }}>
      <p role="status" style={{ fontSize: 13 }}>{t('checklistSessions.conduct.unansweredCount', 'Unanswered criteria: {{count}}', { count: unanswered.length })}</p>
      <Button type="button" variant="secondary" disabled={v.status.navigationLocked} onClick={() => void v.navigateToStep(v.stepOf(unanswered[0]!.index))} style={{ minHeight: 44 }}>
        {t('checklistSessions.conduct.firstUnanswered', 'Go to first unanswered')}
      </Button>
    </div>}
    {v.allowFinishIncomplete && v.editable && unanswered.length > 0 && (
      <p style={hint}>{t('checklistSessions.conduct.skipUnansweredHint', 'Criteria you have not answered will be recorded as skipped and left out of the result.')}</p>
    )}
    <ConductSignature instance={v.instance} editable={v.editable} disabled={v.status.navigationLocked} onSigned={v.updateInstance} />
  </>;
}

/**
 * PR 319: the step space is every criterion plus one trailing "structured feedback" step. "Next"
 * turns into "Complete" only on that last step, gated by canComplete.
 */
export function ConductRun({ v }: { v: ConductView }) {
  return <>
    <ConductOverviewPanel v={v} />
    <div hidden={v.steps.overviewOpen}>
      <ConductStepBody v={v} />
      {v.current.isLastStep && <LastStepNotes v={v} />}
      <ConductNav v={v} />
    </div>
  </>;
}
