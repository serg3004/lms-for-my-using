import { useState } from 'react';

import { useRights } from '../../shared/rights.js';
import { AssignWindow, type AssignPreset } from './AssignWindow.js';
import { DueWindow } from './DueWindow.js';
import { findCourseTitle, type AssignmentRow } from './model.js';
import { ProgressWindow } from './ProgressWindow.js';
import type { AssignmentActions } from './useAssignmentActions.js';
import type { AssignmentsData } from './useAssignmentsData.js';

type Open = { kind: 'assign'; preset: AssignPreset } | { kind: 'progress' | 'due'; id: string } | null;

/** `/admin/assignments?new=1[&course=…][&user=…]` opens the window of a new assignment at once. */
function fromAddress(): Open {
  const query = new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search);
  return query.get('new') === '1' ? { kind: 'assign', preset: { courseId: query.get('course') ?? undefined, userId: query.get('user') ?? undefined } } : null;
}

export function useAssignmentWindows(mayAssign: boolean) {
  const [open, setOpen] = useState<Open>(() => (mayAssign ? fromAddress() : null));
  const [removing, setRemoving] = useState<{ ids: string[]; after?: (() => void) | undefined } | null>(null);
  return {
    open,
    removing,
    close: () => setOpen(null),
    assign: (preset: AssignPreset) => setOpen({ kind: 'assign', preset }),
    progress: (row: AssignmentRow) => setOpen({ kind: 'progress', id: row.id }),
    due: (row: AssignmentRow) => setOpen({ kind: 'due', id: row.id }),
    remove: (ids: string[], after?: () => void) => setRemoving({ ids, after }),
    closeRemove: () => setRemoving(null),
  };
}

type Props = {
  windows: ReturnType<typeof useAssignmentWindows>;
  data: AssignmentsData;
  rows: AssignmentRow[];
  nameOf: (row: AssignmentRow) => string;
  folderId: string | null;
  actions: AssignmentActions;
  reload: () => Promise<void>;
};

/** The three windows of the list: a new assignment, the progress of one and its due date. */
export function AssignmentWindows({ windows, data, rows, nameOf, folderId, actions, reload }: Props) {
  const rights = useRights();
  const { open } = windows;
  const done = (message: string, tone?: 'error') => {
    windows.close();
    actions.toast.show(message, tone);
    void reload();
  };
  if (!open) return null;
  if (open.kind === 'assign') return <AssignWindow data={data} folderId={folderId} onClose={windows.close} onDone={done} preset={open.preset} />;
  const row = rows.find((item) => item.id === open.id);
  if (!row) return null;
  const user = data.users.find((item) => item.id === row.userId);
  const recorded = data.progressItems.find((item) => item.userId === row.userId && item.courseId === row.courseId && item.lessonId === null)?.score ?? null;
  if (open.kind === 'due') return <DueWindow courseTitle={findCourseTitle(data.courses, row.courseId)} name={nameOf(row)} onClose={windows.close} onDone={done} row={row} user={user} />;
  return <ProgressWindow canCertify={rights.issueCertificate} course={data.courses.find((item) => item.id === row.courseId)} name={nameOf(row)} onClose={windows.close} onDone={done} recorded={recorded} row={row} user={user} />;
}
