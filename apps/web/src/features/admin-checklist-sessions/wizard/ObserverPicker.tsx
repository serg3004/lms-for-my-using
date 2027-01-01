import type { TFunction } from 'i18next';
import type { ChecklistSessionParticipant } from '../../../shared/api/types.js';
import { Button, Card, Input } from '../../../shared/ui.js';
import { formatParticipantName } from '../domain.js';
import type { SessionWizard } from './useSessionWizard.js';

/** The chosen observer; in observer mode they cannot be changed. */
function ChosenObserver({ w, chosen, t }: { w: SessionWizard; chosen: ChecklistSessionParticipant; t: TFunction }) {
  const fixed = w.observer.fixed;
  return <Card compact>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
      <span className="ds-wizard-dialog__picklist-text" style={fixed ? { flexBasis: '100%', flexDirection: 'column', alignItems: 'flex-start', gap: 4 } : undefined}>
        <span className="ds-wizard-dialog__picklist-name" style={fixed ? { whiteSpace: 'normal', overflowWrap: 'anywhere' } : undefined}>{formatParticipantName(chosen)}</span>
        <span className="ds-wizard-dialog__picklist-email" style={fixed ? { maxWidth: '100%' } : undefined}>{chosen.email}</span>
      </span>
      {!fixed && <Button onClick={() => w.observer.setSelection(null)} size="sm" type="button" variant="secondary">
        {t('admin.checklists.sessions.wizard.observerChange', 'Change observer')}
      </Button>}
      {fixed && <span style={{ flexBasis: '100%', color: 'var(--color-text-muted)', fontSize: 13 }}>{t('checklistSessions.conduct.ownObserver', 'You will conduct this session.')}</span>}
    </div>
  </Card>;
}

export function ObserverPicker({ w, t }: { w: SessionWizard; t: TFunction }) {
  const { observer } = w;
  if (observer.selected) return <ChosenObserver w={w} chosen={observer.selected} t={t} />;
  return <>
    <Input
      aria-label={t('admin.checklists.sessions.wizard.observerSearch', 'Find observer')}
      onChange={(e) => observer.setSearch(e.target.value)}
      placeholder={t('admin.checklists.sessions.wizard.observerSearch', 'Find observer')}
      value={observer.search}
    />
    <ul className="ds-wizard-dialog__picklist">
      {observer.results.map((participant) => (
        <li key={participant.id}>
          <label>
            <input checked={false} name="observer" onChange={() => w.selectObserver(participant)} type="radio" />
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
