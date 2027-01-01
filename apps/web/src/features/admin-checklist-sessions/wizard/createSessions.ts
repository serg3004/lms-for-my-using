import {
  bulkCreateChecklistSessions, getChecklistSession, importChecklistSessions, transitionChecklistSession, type SessionImportRow,
} from '../../../shared/api/checklistSessions.js';
import { partitionBulkCreateResults, toSessionScheduledAt } from '../domain.js';
import type { ScheduleForm } from './useScheduleForm.js';

export type Created = { created: number; skipped: number; failed: number };
type Request = {
  checklistId: string; observerId: string; learnerIds: string[]; schedule: ScheduleForm;
  /** Set in the import mode: the server reads the employees from the file itself. */
  file: File | null;
  operationId: (settings: object, file: File) => string;
};

/** A session that should start now is started; if that fails it stays scheduled and can be started from the list. */
async function startNow(sessionId: string) {
  try {
    const session = await getChecklistSession(sessionId);
    await transitionChecklistSession(sessionId, 'start', session.version, crypto.randomUUID());
  } catch {
    // The session exists either way; the outcome of the bulk creation is unaffected.
  }
}

async function send({ checklistId, observerId, learnerIds, schedule, file, operationId }: Request) {
  const { mode, scheduledAt, grouping, individual, locationPolicy: locationCapturePolicy, timezone } = schedule;
  const shared = { scheduledAt: mode === 'later' ? toSessionScheduledAt(scheduledAt) : null, durationMinutes: schedule.durationMinutes.trim() ? Number(schedule.durationMinutes) : null };
  if (file) {
    const settings = { checklistId, observerId, ...shared, locationCapturePolicy, timezone };
    return importChecklistSessions(file, { ...settings, operationId: operationId(settings, file) });
  }
  return bulkCreateChecklistSessions({ checklistId, learnerIds, observerId, ...(grouping === 'individual' ? { schedules: individual! } : shared), locationCapturePolicy, timezone });
}

/** Creates the sessions and says how many were created, skipped and failed, with the rows of an imported file. */
export async function createSessions(request: Request): Promise<{ counts: Created; rows: SessionImportRow[] | null }> {
  const result: Awaited<ReturnType<typeof bulkCreateChecklistSessions>> & { rows?: SessionImportRow[] } = await send(request);
  if (request.schedule.grouping === 'shared' && request.schedule.mode === 'now') {
    const createdIds = result.results.filter((r) => r.status === 'created' && r.sessionId).map((r) => r.sessionId!);
    await Promise.all(createdIds.map(startNow));
  }
  if (result.rows) return { counts: { created: result.created, skipped: result.skipped, failed: result.failed }, rows: result.rows };
  const parts = partitionBulkCreateResults(result);
  return { counts: { created: parts.created.length, skipped: parts.skipped.length, failed: parts.failed.length }, rows: null };
}
