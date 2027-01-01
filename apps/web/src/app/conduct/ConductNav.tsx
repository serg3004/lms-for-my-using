import { Button } from '../../shared/ui.js';
import { nextConductStep } from '../checklistConductOverview.js';
import { needsSignature } from '../ConductSignature.js';
import type { ConductView } from './conductView.js';

const grow = { flex: 1, minHeight: 44 } as const;

/** «Next», which turns into «Complete» on the last step. */
function ForwardButton({ v }: { v: ConductView }) {
  const { t, current, status, steps } = v;
  if (current.isLastStep) {
    return <Button type="button" disabled={status.navigationLocked || !v.canComplete || needsSignature(v.instance)} onClick={() => void v.transition('complete')} style={grow}>
      {t('checklistSessions.conduct.complete', 'Complete')}
    </Button>;
  }
  return <Button type="button" disabled={status.navigationLocked || (current.isContextStep && !v.contextComplete)}
    onClick={() => void v.navigateToStep(nextConductStep(v.criteria, current.boundedIndex, v.contextFields.length > 0, steps.hideAnswered))} style={grow}>
    {t('checklistSessions.conduct.next', 'Next')}
  </Button>;
}

export function ConductNav({ v }: { v: ConductView }) {
  const { t, current, status, session } = v;
  const running = session.status === 'in_progress';
  return <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginTop: 16 }}>
    <Button type="button" variant="secondary" disabled={current.boundedIndex === 0 || status.navigationLocked} onClick={() => void v.navigateToStep(current.boundedIndex - 1)} style={grow}>
      {t('checklistSessions.conduct.back', 'Back')}
    </Button>
    <Button type="button" variant="secondary" disabled={status.navigationLocked} onClick={() => void v.transition(running ? 'pause' : 'resume')} style={grow}>
      {running ? t('checklistSessions.conduct.pause', 'Pause') : t('checklistSessions.conduct.resume', 'Resume')}
    </Button>
    <ForwardButton v={v} />
  </div>;
}
