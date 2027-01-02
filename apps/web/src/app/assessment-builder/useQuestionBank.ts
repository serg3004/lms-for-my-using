import { useCallback, useEffect, useState } from 'react';

import { apiRequest } from '../../shared/apiClient.js';
import { newEditorQuestion, type EditorQuestion } from './editorModel.js';
import { importBankFile, questionContent, writeBank, type Bank, type Entry, type Usage } from './questionBankData.js';

type Options = {
  disabled: boolean; selectedId?: string;
  open?: boolean; onOpenChange?: (open: boolean) => void;
  changed: () => void;
};

/** Open or closed: owned here unless the editor owns it. */
function useBankOpen(selectedId: string | undefined, controlledOpen: boolean | undefined, onOpenChange: ((open: boolean) => void) | undefined) {
  const [ownOpen, setOwnOpen] = useState(Boolean(selectedId));
  const controlled = controlledOpen !== undefined;
  const open = controlled ? controlledOpen : ownOpen;
  const setOpen = useCallback((value: boolean) => { if (controlled) onOpenChange?.(value); else setOwnOpen(value); }, [controlled, onOpenChange]);
  return { open, setOpen, controlled };
}

/** What the bank shows: folders and the entries found. */
function useBankList(open: boolean, onError: () => void) {
  const [bank, setBank] = useState<Bank>({ folders: [], entries: [] });
  const [folderId, setFolderId] = useState('');
  const [search, setSearch] = useState('');
  const [revision, setRevision] = useState(0);
  const [page, setPage] = useState(1);
  // What is typed for a new folder and a random sample stays while the bank is closed and opened again.
  const [newFolder, setNewFolder] = useState('');
  const [sampleSize, setSampleSize] = useState(1);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const query = new URLSearchParams({ search, page: String(page), ...(folderId ? { folderId } : {}) });
    const timer = window.setTimeout(() => {
      void apiRequest<Bank>(`/question-bank?${query}`, { signal: controller.signal }).then(setBank, () => {
        if (!controller.signal.aborted) onError();
      });
    }, 200);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [open, search, folderId, revision, page, onError]);

  const reload = () => setRevision((value) => value + 1);
  return { bank, folderId, setFolderId, search, setSearch, page, setPage, reload, newFolder, setNewFolder, sampleSize, setSampleSize };
}

/** The question that is being written or edited; the usage list is shown before an existing one is changed. */
function useBankEntry({ selectedId, setOpen, onError }: { selectedId: string | undefined; setOpen: (open: boolean) => void; onError: () => void }) {
  const [editor, setEditor] = useState<EditorQuestion[]>([]);
  const [entryId, setEntryId] = useState<string>();
  const [usage, setUsage] = useState<Usage>();

  function edit(entry: Entry) {
    setEntryId(entry.id);
    setUsage(undefined);
    setEditor([{ ...newEditorQuestion(), ...entry.content,
      options: entry.content.options.map((option) => ({ ...option, id: crypto.randomUUID() })),
    }]);
  }

  useEffect(() => {
    if (!selectedId) return;
    const controller = new AbortController();
    setOpen(true);
    void apiRequest<Entry>(`/question-bank/${selectedId}`, { signal: controller.signal }).then(edit, () => {
      if (!controller.signal.aborted) onError();
    });
    return () => controller.abort();
  }, [selectedId, setOpen, onError]);

  return { editor, setEditor, entryId, setEntryId, usage, setUsage, edit };
}

type Parts = { list: ReturnType<typeof useBankList>; entry: ReturnType<typeof useBankEntry>; changed: () => void };

async function saveEntry({ list, entry, changed }: Parts) {
  const { editor, setEditor, entryId, usage, setUsage } = entry;
  const [question] = editor;
  if (!question) return;
  const content = questionContent(question);
  if (entryId && !usage) {
    setUsage(await apiRequest<Usage>(`/question-bank/${entryId}/usage`));
    return;
  }
  if (entryId) {
    await writeBank(`/question-bank/${entryId}`, { content, confirmation: usage?.confirmation }, 'PATCH');
    changed();
  } else {
    await writeBank('/question-bank', { folderId: list.folderId, content });
    setEditor([]);
    list.reload();
  }
}

export function useQuestionBank({ selectedId, open: controlledOpen, onOpenChange, changed }: Options) {
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [rowErrors, setRowErrors] = useState<number[]>([]);
  const onError = useCallback(() => setError(true), []);
  const view = useBankOpen(selectedId, controlledOpen, onOpenChange);
  const list = useBankList(view.open, onError);
  const entry = useBankEntry({ selectedId, setOpen: view.setOpen, onError });

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(false);
    try { await action(); }
    catch { setError(true); }
    finally { setBusy(false); }
  }

  const save = () => saveEntry({ list, entry, changed });
  async function upload(file: File) {
    const result = await importBankFile(file, list.folderId);
    setRowErrors(result.errors);
    list.reload();
  }

  return { ...view, ...list, ...entry, error, busy, rowErrors, run, save, upload };
}
