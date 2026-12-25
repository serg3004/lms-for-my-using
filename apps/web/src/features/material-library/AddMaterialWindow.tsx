import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { LibraryFolder } from '../../shared/api/libraryFolders.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { Button } from '../../shared/ui.js';
import { WindowFrame } from '../../shared/windowFrame.js';
import { addFiles, addLink, inputProblem, mergeFiles } from './addMaterial.js';
import { FilePicker, FolderAndNote, LinkFields, ModeTabs } from './AddMaterialParts.js';

/** Stage 28.3: the window «Добавить материал» (reference `dlg-material`): a file (several at once) or a link, a folder and a description. */
export function AddMaterialWindow({ folders, folderId, onClose, onAdded }: {
  folders: readonly LibraryFolder[];
  /** The open folder: where the new material goes unless another is chosen. */
  folderId: string | null;
  onClose: () => void;
  onAdded: (count: number) => void;
}) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<'file' | 'link'>('file');
  const [files, setFiles] = useState<File[]>([]);
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [folder, setFolder] = useState(folderId ?? '');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  function pick(list: FileList | File[]) {
    const next = mergeFiles(files, list);
    if (next.tooBig) setError(t('learn.mat.tooBig'));
    setFiles(next.files);
  }

  async function submit() {
    const wrong = inputProblem({ mode, files, url, title }, t);
    setError(wrong ?? '');
    if (wrong) return;
    const common = { ...(folder ? { folderId: folder } : {}), ...(description.trim() ? { description: description.trim() } : {}) };
    setBusy(true);
    try {
      if (mode === 'file') onAdded(await addFiles(files, title, common));
      else { await addLink(url, title, common); onAdded(1); }
    } catch { setError(t('admin.materialLibrary.saveError')); } finally { setBusy(false); }
  }

  return (
    <WindowFrame
      onClose={onClose}
      open
      title={t('learn.mat.add')}
      wide
      footer={<>
        <Button type="button" variant="secondary" onClick={onClose}>{t('common.cancel')}</Button>
        <Button type="button" disabled={busy} onClick={() => void submit()}><LineIcon name="plus" size={16} />{files.length > 1 && mode === 'file' ? t('learn.mat.addN', { count: files.length }) : t('learn.mat.addBtn')}</Button>
      </>}
    >
      <ModeTabs mode={mode} onMode={setMode} t={t} />
      {mode === 'file'
        ? <FilePicker files={files} onPick={pick} onRemove={(index) => setFiles(files.filter((_, at) => at !== index))} onTitle={setTitle} t={t} title={title} />
        : <LinkFields onTitle={setTitle} onUrl={setUrl} t={t} title={title} url={url} />}
      <FolderAndNote description={description} folder={folder} folders={folders} onDescription={setDescription} onFolder={setFolder} t={t} />
      {error ? <p className="admin-form__error" role="alert">{error}</p> : null}
    </WindowFrame>
  );
}
