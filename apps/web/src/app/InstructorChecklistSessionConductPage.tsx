import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import { ObserverPageLayout } from '../shared/observerLayout.js';
import { ChecklistSessionConduct } from './ChecklistSessionConduct.js';
import { WorkplaceChecksOffNotice } from '../shared/WorkplaceChecksOff.js';

/**
 * PR 319: the observer conducts a session on its own route
 * (`/instructor/checklists/sessions/:sessionId`) instead of local component state inside
 * InstructorChecklistReviewsPage.
 */
export function InstructorChecklistSessionConductPage({ sessionId }: { sessionId: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();

  return (
    <ObserverPageLayout>
      <div style={{ padding: '24px 0' }}>
        {/* An instructor and a mentor also meet it under the tabs of the other screens; here there are none. */}
        <WorkplaceChecksOffNotice />
        <ChecklistSessionConduct onBack={() => navigate('/instructor/checklists/sessions')} sessionId={sessionId} t={t} />
      </div>
    </ObserverPageLayout>
  );
}
