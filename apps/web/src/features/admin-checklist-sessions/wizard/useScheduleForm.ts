import { useState } from 'react';
import type { ChecklistGeolocationPolicy } from '../../../shared/api/types.js';
import { buildIndividualSessionSchedules, canProceedFromScheduleStep, type ScheduleMode, type SessionScheduleDraft } from '../domain.js';

/** When and where: one time for everyone or a time for each employee. */
export function useScheduleForm(learnerIds: string[]) {
  const [mode, setMode] = useState<ScheduleMode>('now');
  const [scheduledAt, setScheduledAt] = useState('');
  const [locationPolicy, setLocationPolicy] = useState<ChecklistGeolocationPolicy>('off');
  const [grouping, setGrouping] = useState<'shared' | 'individual'>('shared');
  const [durationMinutes, setDurationMinutes] = useState('');
  const [drafts, setDrafts] = useState<Record<string, SessionScheduleDraft>>({});
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const sharedDraft = { scheduledAt, durationMinutes };
  const individual = buildIndividualSessionSchedules(learnerIds, drafts, sharedDraft, timezone);
  return {
    mode, setMode, scheduledAt, setScheduledAt, locationPolicy, setLocationPolicy, grouping, setGrouping, durationMinutes, setDurationMinutes, timezone, individual,
    valid: grouping === 'individual' ? individual !== null : canProceedFromScheduleStep(mode, scheduledAt, durationMinutes),
    draftFor: (learnerId: string) => drafts[learnerId] ?? sharedDraft,
    updateDraft(learnerId: string, patch: Partial<SessionScheduleDraft>) {
      setDrafts((previous) => ({ ...previous, [learnerId]: { ...(previous[learnerId] ?? sharedDraft), ...patch } }));
    },
    reset() { setGrouping('shared'); setDurationMinutes(''); setDrafts({}); setMode('now'); setScheduledAt(''); setLocationPolicy('off'); },
  };
}

export type ScheduleForm = ReturnType<typeof useScheduleForm>;
