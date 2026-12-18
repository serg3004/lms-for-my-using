import { apiRequest } from '../apiClient.js';

/** Stage 27.10: moves the due date of an open assignment (`null` removes the date). */
export function updateAssignmentDue(assignmentId: string, dueAt: string | null) {
  return apiRequest<{ id: string; dueAt: string | null }>(`/assignments/${encodeURIComponent(assignmentId)}/due`, {
    method: 'PATCH',
    body: JSON.stringify({ dueAt }),
  });
}

export function deleteAssignment(assignmentId: string) {
  return apiRequest<{ id: string; deleted: boolean }>(`/assignments/${encodeURIComponent(assignmentId)}`, { method: 'DELETE' });
}

/** A notification to the learners of open assignments; at most 50 at a time. */
export async function sendAssignmentReminders(assignmentIds: string[]) {
  let sent = 0;
  let failed = 0;
  for (let offset = 0; offset < assignmentIds.length; offset += 50) {
    const result = await apiRequest<{ sent: number; failed: number }>('/assignments/reminders', {
      method: 'POST',
      body: JSON.stringify({ assignmentIds: assignmentIds.slice(offset, offset + 50) }),
    });
    sent += result.sent;
    failed += result.failed;
  }
  return { sent, failed };
}
