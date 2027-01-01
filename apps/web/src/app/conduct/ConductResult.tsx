import { checklistResultText } from '../../shared/checklistResultText.js';
import { COLORS } from './colors.js';
import type { ConductView } from './conductView.js';

/** What a completed check came to; a check without points only says it is done. */
export function ConductResult({ v }: { v: ConductView }) {
  const { t, instance } = v;
  if (instance.checklist?.scoringMode === 'none') {
    return <div style={{ marginTop: 20, borderRadius: 14, padding: '16px 18px', background: COLORS.successSoft }}>
      {t('checklists.finishedNoPointsDone', 'The check is completed')}
    </div>;
  }
  return <div style={{ marginTop: 20, borderRadius: 14, padding: '16px 18px', background: instance.passed ? COLORS.successSoft : COLORS.soft, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
    <span>{instance.passed ? t('checklists.resultPassed', 'Passed') : t('checklists.resultNotPassed', 'Not passed')}</span>
    <strong>
      {checklistResultText(instance, true, t)}
    </strong>
  </div>;
}
