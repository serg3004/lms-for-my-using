import { useEffect, useState } from 'react';
import type { TFunction } from 'i18next';
import type { ChecklistInstanceSummary, ChecklistSessionSummary } from '../../shared/api/types.js';
import { CHECKLIST_SESSION_STATUS_BADGE_VARIANT } from '../../shared/checklistStatus.js';
import { RichText } from '../../shared/RichText.js';
import { Avatar, Badge } from '../../shared/ui.js';
import { COLORS } from './colors.js';
import { formatElapsed } from './conductModel.js';

/** The time the session has been going; it stands still while paused. */
function useElapsed(session: ChecklistSessionSummary) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (session.status !== 'in_progress') return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [session.status]);
  if (!session.startedAt) return null;
  const until = session.status === 'paused' && session.pausedAt ? new Date(session.pausedAt).getTime() : now;
  return formatElapsed(Math.max(0, until - new Date(session.startedAt).getTime()));
}

export function ConductHeader({ session, instance, t }: { session: ChecklistSessionSummary; instance: ChecklistInstanceSummary; t: TFunction }) {
  const elapsed = useElapsed(session);
  // PR 456: in a free pass the employee and the observer are the same person: no block with their own name.
  const ownName = instance.checklist?.accessMode === 'free';
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 0' }}>
      {!ownName && <Avatar firstName={session.learner.firstName} lastName={session.learner.lastName} size="lg" />}
      <div style={{ flex: 1, minWidth: 0 }}>
        {!ownName && <p style={{ margin: 0, fontWeight: 700, color: COLORS.text }}>
          {session.learner.firstName} {session.learner.lastName}
        </p>}
        <p style={ownName ? { margin: 0, fontWeight: 700, color: COLORS.text } : { margin: 0, color: COLORS.muted, fontSize: 13 }}><RichText value={instance.checklist?.title ?? session.checklist.title} /></p>
      </div>
      <div style={{ display: 'grid', justifyItems: 'end', gap: 4 }}>
        <Badge variant={CHECKLIST_SESSION_STATUS_BADGE_VARIANT[session.status]} style={session.status === 'in_progress' ? { color: COLORS.text } : undefined}>
          {t(`checklistSessions.status.${session.status}`, session.status)}
        </Badge>
        {elapsed && <span style={{ fontSize: 12, color: COLORS.muted, fontVariantNumeric: 'tabular-nums' }}>{elapsed}</span>}
      </div>
    </div>
  );
}
