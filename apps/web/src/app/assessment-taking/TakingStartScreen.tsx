import type { CSSProperties } from 'react';
import { AssessmentMaterial } from '../../features/assessment-materials/AssessmentMaterial.js';
import type { AssessmentSummary } from '../../shared/apiClient.js';
import { RichText } from '../../shared/RichText.js';
import { touchTarget } from './types.js';
import type { Taking } from './useTaking.js';

/** The title screen: what the test is about and «start». */
export function TakingStartScreen({ q, assessment, count, style }: { q: Taking; assessment: AssessmentSummary; count: number; style: CSSProperties | undefined }) {
  const { t } = q;
  return <div className="learner-quiz learner-start" style={style}>
    <AssessmentMaterial value={assessment.material} />
    <h1>{assessment.title}</h1>
    {assessment.description && <RichText value={assessment.description} />}
    {assessment.mode !== 'survey' && <ul className="learner-start__facts">
      <li><strong>{count}</strong><span>{t('assessments.factQuestions')}</span></li>
      <li><strong>{assessment.timeLimitMinutes ? t('assessments.minutesShort', { count: assessment.timeLimitMinutes }) : t('assessments.unlimited')}</strong><span>{t('assessments.factTime')}</span></li>
      <li><strong>{assessment.passingScore}%</strong><span>{t('assessments.factPassing')}</span></li>
      <li><strong>{assessment.maxAttempts ?? t('assessments.unlimited')}</strong><span>{t('assessments.factAttempts')}</span></li>
    </ul>}
    <div className="learner-start__action">
      <button type="button" className="learner-btn learner-btn--primary" style={touchTarget} onClick={() => q.setTitleAccepted(true)}>
        {t('assessments.startBtn')}
      </button>
    </div>
  </div>;
}
