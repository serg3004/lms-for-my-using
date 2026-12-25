import { useState } from 'react';
import type { TFunction } from 'i18next';

import { getMaterialUsage, setMaterialStatus, type LibraryMaterial } from '../../shared/api/materialLibrary.js';
import { apiRequest } from '../../shared/apiClient.js';

type Env = {
  t: TFunction;
  /** Shows a short message to the person. */
  say: (text: string) => void;
  /** Loads the list and the folders again. */
  reload: () => Promise<void>;
  onFailed: () => void;
  onGone: () => void;
};

export type Deletion = { ids: string[]; message: string };

/** Delete (after telling where the material is used), archive and restore, copy of a link or a name. */
export function useMaterialActions({ t, say, reload, onFailed, onGone }: Env) {
  const [deletion, setDeletion] = useState<Deletion | null>(null);
  const [busy, setBusy] = useState(false);

  async function askDelete(list: LibraryMaterial[]) {
    setBusy(true);
    try {
      const usage = await Promise.all(list.map((material) => getMaterialUsage(material.id)));
      const places = usage.reduce((sum, item) => sum + item.places.length, 0);
      const names = [...new Set(usage.flatMap((item) => item.places.map((place) => place.courseTitle)))].join(', ');
      const message = list.length > 1 ? t('learn.mat.removeConfirmText', { count: list.length })
        : places > 0 ? t('admin.materialLibrary.deleteUsed', { count: places, names }) : t('admin.materialLibrary.deleteUnused');
      setDeletion({ ids: list.map((material) => material.id), message });
    } catch { onFailed(); } finally { setBusy(false); }
  }

  async function confirmDelete() {
    if (!deletion) return;
    setBusy(true);
    try {
      for (const id of deletion.ids) await apiRequest(`/materials/${encodeURIComponent(id)}`, { method: 'DELETE' });
      setDeletion(null);
      onGone();
      say(t('learn.mat.deleted'));
      await reload();
    } catch { onFailed(); } finally { setBusy(false); }
  }

  async function archiveMany(list: LibraryMaterial[], to: 'active' | 'archived') {
    try {
      for (const material of list) await setMaterialStatus(material.id, to);
      const key = to === 'archived' ? ['learn.mat.bulkArchived', 'learn.mat.archived'] : ['learn.mat.bulkRestored', 'learn.mat.restored'];
      say(list.length > 1 ? t(key[0]!, { count: list.length }) : t(key[1]!));
      onGone();
      await reload();
    } catch { onFailed(); }
  }

  function copy(material: LibraryMaterial) {
    const link = material.kind === 'link';
    void navigator.clipboard?.writeText(link ? material.fileUrl ?? '' : material.title).then(() => say(t(link ? 'learn.mat.linkCopied' : 'learn.mat.nameCopied')), () => undefined);
  }

  return { deletion, setDeletion, busy, askDelete, confirmDelete, archiveMany, copy };
}
