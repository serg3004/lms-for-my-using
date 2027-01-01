import type { TFunction } from 'i18next';
import { Badge, Button, InlineFeedback, Input } from '../../../shared/ui.js';
import { formatParticipantName, MAX_BULK_SESSION_LEARNERS } from '../domain.js';
import type { SessionWizard } from './useSessionWizard.js';

type Props = { w: SessionWizard; t: TFunction };

/** The chosen employees as removable chips. */
function Chips({ w, t }: Props) {
  if (w.learners.selected.size === 0) return null;
  return <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
    {[...w.learners.selected.values()].map((participant) => (
      <Badge key={participant.id} variant="accent">
        {formatParticipantName(participant)}
        <button
          aria-label={t('admin.checklists.sessions.wizard.learnerRemove', 'Remove {{name}}', { name: formatParticipantName(participant) })}
          onClick={() => w.learners.toggle(participant)}
          style={{ minWidth: 24, minHeight: 24, border: 0, background: 'transparent', color: 'inherit', font: 'inherit', cursor: 'pointer' }}
          type="button"
        >
          <span aria-hidden="true">×</span>
        </button>
      </Badge>
    ))}
  </div>;
}

/** Loading, failure or nobody found. */
function LookupState({ w, t, empty }: Props & { empty: boolean }) {
  const { lookup, retry } = w.learners;
  if (lookup === 'loading') return <p role="status">{t('checklistSessions.conduct.participantsLoading', 'Loading employees...')}</p>;
  if (lookup === 'error') {
    return <InlineFeedback tone="error">
      {t('checklistSessions.conduct.participantsError', 'Unable to load employees.')}
      <Button variant="secondary" onClick={retry}>{t('checklistSessions.conduct.retry', 'Retry')}</Button>
    </InlineFeedback>;
  }
  return empty ? <p role="status">{t('checklistSessions.conduct.participantsEmpty', 'No employees found in your scope. Try another search or contact an administrator.')}</p> : null;
}

export function LearnerPicker({ w, t }: Props) {
  const { selected, search, setSearch, results, toggle } = w.learners;
  const limitReached = selected.size >= MAX_BULK_SESSION_LEARNERS;
  const options = results.filter((participant) => participant.id !== w.observer.selected?.id);
  return <>
    <Input
      aria-label={t('admin.checklists.sessions.wizard.learnerSearch', 'Find employee')}
      onChange={(e) => setSearch(e.target.value)}
      placeholder={t('admin.checklists.sessions.wizard.learnerSearch', 'Find employee')}
      value={search}
    />
    <p aria-live="polite">{t('admin.checklists.sessions.wizard.learnersSelected', '{{count}} of {{max}} selected', { count: selected.size, max: MAX_BULK_SESSION_LEARNERS })}</p>
    <Chips w={w} t={t} />
    {limitReached && <p role="status">{t('admin.checklists.sessions.wizard.learnersLimitReached', 'Limit reached: at most {{max}} employees per batch. Remove someone to add another.', { max: MAX_BULK_SESSION_LEARNERS })}</p>}
    <LookupState w={w} t={t} empty={options.length === 0} />
    <ul className="ds-wizard-dialog__picklist">
      {options.map((participant) => (
        <li key={participant.id}>
          <label>
            <input
              checked={selected.has(participant.id)}
              disabled={limitReached && !selected.has(participant.id)}
              onChange={() => toggle(participant)}
              type="checkbox"
            />
            <span className="ds-wizard-dialog__picklist-text">
              <span className="ds-wizard-dialog__picklist-name">{formatParticipantName(participant)}</span>
              <span className="ds-wizard-dialog__picklist-email">{participant.email}</span>
            </span>
          </label>
        </li>
      ))}
    </ul>
  </>;
}
