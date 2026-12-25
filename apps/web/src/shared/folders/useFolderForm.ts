import { useEffect, useState, type FormEvent } from 'react';

import type { FolderColor } from '@lms/shared/constants/folder-colors';
import type { DialogFolder, FolderDialogTarget, FolderShareUser } from './FolderDialogs.js';

export type FolderFormValues = { name: string; visibleToStaff: boolean; accessRoles: string[]; color: FolderColor; sharedUsers: FolderShareUser[] };

/** What the person has typed into the window of a folder, loaded from the folder when it is edited, and the saving of it. */
export function useFolderForm<F extends DialogFolder>(target: FolderDialogTarget<F> | null, opts: {
  plain: boolean;
  shareSearch?: (term: string) => Promise<FolderShareUser[]>;
  onSubmit: (values: FolderFormValues) => Promise<void>;
}) {
  const { plain, shareSearch, onSubmit } = opts;
  const [name, setName] = useState('');
  const [color, setColor] = useState<FolderColor>('purple');
  const [visibleToStaff, setVisibleToStaff] = useState(false);
  const [roles, setRoles] = useState<string[]>([]);
  const [shared, setShared] = useState<FolderShareUser[]>([]);
  const [term, setTerm] = useState('');
  const [found, setFound] = useState<FolderShareUser[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!target) return;
    const folder = target.kind === 'edit' ? target.folder : null;
    setName(folder?.name ?? '');
    setVisibleToStaff(folder?.visibleToStaff ?? false);
    setRoles(folder?.accessRoles ?? []);
    setColor(folder?.color ?? (plain ? 'orange' : 'purple'));
    setShared(folder?.sharedUsers ?? []);
    setTerm('');
    setFound([]);
    setError(null);
    setBusy(false);
  }, [target]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!shareSearch || !target || term.trim().length < 2) { setFound([]); return; }
    let current = true;
    const timer = setTimeout(() => { void shareSearch(term.trim()).then((users) => { if (current) setFound(users); }).catch(() => { if (current) setFound([]); }); }, 250);
    return () => { current = false; clearTimeout(timer); };
  }, [term, shareSearch, target]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onSubmit({ name: name.trim(), visibleToStaff, accessRoles: visibleToStaff ? [] : roles, color, sharedUsers: shared });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
      setBusy(false);
    }
  }

  return { name, setName, color, setColor, visibleToStaff, setVisibleToStaff, roles, setRoles, shared, setShared, term, setTerm, found, setFound, busy, error, submit };
}

export type FolderForm = ReturnType<typeof useFolderForm>;
