import { plainText } from '@lms/shared/rich-text';
import type { TFunction } from 'i18next';
import { Button, InlineFeedback } from '../../../shared/ui.js';
import type { SessionWizard } from './useSessionWizard.js';

export function ChecklistStep({ w, t }: { w: SessionWizard; t: TFunction }) {
  const { checklists, selectedId, setSelectedId, loaded, failed, retry } = w.checklist;
  return <div>
    <h3>{t('admin.checklists.sessions.wizard.checklistLabel', 'Checklist')}</h3>
    {!loaded && <p role="status">{t('checklistSessions.conduct.checklistsLoading', 'Loading checklists...')}</p>}
    {failed && <InlineFeedback tone="error">
      {t('checklistSessions.conduct.checklistsError', 'Unable to load checklists.')}
      <Button variant="secondary" onClick={retry}>{t('checklistSessions.conduct.retry', 'Retry')}</Button>
    </InlineFeedback>}
    {loaded && !failed && checklists.length === 0 && (
      <InlineFeedback tone="warning">
        {t('admin.checklists.sessions.wizard.checklistsEmpty', 'There are no published checklists yet. Publish a checklist on the "Checklists" tab first, then create a session.')}
      </InlineFeedback>
    )}
    <ul className="ds-wizard-dialog__picklist">
      {checklists.map((checklist) => (
        <li key={checklist.id}>
          <label>
            <input checked={selectedId === checklist.id} name="checklist" onChange={() => setSelectedId(checklist.id)} type="radio" />
            {plainText(checklist.title)}
          </label>
        </li>
      ))}
    </ul>
  </div>;
}
