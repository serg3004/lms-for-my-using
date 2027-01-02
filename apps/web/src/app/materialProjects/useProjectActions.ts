import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { FolderColor } from '@lms/shared/constants/folder-colors';

import { referenceFor } from '../../features/material-projects/createProjectObject.js';
import { createProjectItem, type ItemKind } from '../../shared/api/materialProjects.js';
import { useSession } from '../../shared/session.js';
import { useUrlState } from '../../shared/urlState.js';
import type { ProjectDialog } from './ProjectParts.js';

/** What the person has typed and ticked in the open project, and the changes sent from it. */
export function useProjectActions(projectId: string, folderId: string | null, onChanged: () => void) {
  const { t } = useTranslation();
  const { currentUser } = useSession();
  const [stamp, setStamp] = useState(0);
  const [search, setSearch] = useUrlState('q', '');
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [dialog, setDialog] = useState<ProjectDialog>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const reload = () => { setPicked(new Set()); setStamp((value) => value + 1); onChanged(); };

  async function act(action: () => Promise<unknown>) {
    setProblem(null);
    try { await action(); reload(); } catch { setProblem(t('admin.mp.saveError', 'Unable to save. Try again later.')); }
  }

  async function create(kind: ItemKind, title: string, url: string, color: FolderColor) {
    const reference = await referenceFor(kind, currentUser!.organizationId, title);
    await createProjectItem(projectId, { kind, title, parentId: folderId ?? undefined, ...(kind === 'link' ? { url } : {}), ...(kind === 'folder' ? { color } : {}), ...reference });
    setDialog(null);
    reload();
  }

  const select = (ids: string[], on: boolean) => setPicked((current) => { const next = new Set(current); for (const id of ids) { if (on) next.add(id); else next.delete(id); } return next; });

  return { stamp, search, setSearch, picked, setPicked, select, dialog, setDialog, problem, reload, act, create };
}
