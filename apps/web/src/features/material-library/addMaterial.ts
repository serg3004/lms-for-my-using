import type { TFunction } from 'i18next';

import { bulkLibraryFolders } from '../../shared/api/libraryFolders.js';
import { createLibraryMaterial, updateMaterial, type LibraryMaterial } from '../../shared/api/materialLibrary.js';
import { uploadMaterialFileWithProgress } from '../../shared/apiClient.js';

const MAX_BYTES = 500 * 1_048_576;

type Common = { folderId?: string; description?: string };

/** Creates a material for every file and uploads it; returns how many were added. */
export async function addFiles(files: File[], title: string, common: Common): Promise<number> {
  for (const file of files) {
    const created = await createLibraryMaterial({ title: (files.length === 1 && title.trim()) || file.name.replace(/\.[a-z0-9]+$/i, ''), kind: 'file', fileName: file.name, ...common });
    await uploadMaterialFileWithProgress(created.id, file, () => undefined);
  }
  return files.length;
}

export async function addLink(url: string, title: string, common: Common) {
  await createLibraryMaterial({ title: title.trim(), kind: 'link', fileUrl: url.trim(), ...common });
}

export const isWebAddress = (value: string) => /^https?:\/\/[^\s.]+\.[^\s]+$/i.test(value.trim());

/** The files that are picked plus the new ones (a file is taken once; a file over the limit is left out and `tooBig` says so). */
export function mergeFiles(known: File[], added: FileList | File[]): { files: File[]; tooBig: boolean } {
  const files = [...known];
  let tooBig = false;
  for (const file of Array.from(added)) {
    if (file.size > MAX_BYTES) tooBig = true;
    else if (!files.some((other) => other.name === file.name && other.size === file.size)) files.push(file);
  }
  return { files, tooBig };
}

/** Saves the edited fields of a material and moves it when another folder is chosen. */
export async function saveMaterial(material: LibraryMaterial, draft: { title: string; url: string; description: string; folderId: string }) {
  const link = material.kind === 'link';
  await updateMaterial(material.id, { title: draft.title.trim(), description: draft.description.trim() || null, ...(link ? { fileUrl: draft.url.trim() } : {}) });
  if ((material.folderId ?? '') !== draft.folderId) await bulkLibraryFolders('material', 'item', [material.id], { action: 'move', parentId: draft.folderId || null });
}

/** The first thing wrong with what is typed into the window «Добавить материал», or null. */
export function inputProblem(input: { mode: 'file' | 'link'; files: File[]; url: string; title: string }, t: TFunction): string | null {
  if (input.mode === 'file') return input.files.length === 0 ? t('learn.mat.pickFile') : null;
  if (!isWebAddress(input.url)) return t('learn.mat.badUrl');
  return input.title.trim() ? null : t('learn.mat.needTitle');
}
