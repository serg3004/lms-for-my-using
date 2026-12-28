import { createLongreadFiles, longreadPath, type LongreadFile } from '../../shared/api/longreads.js';
import { uploadMaterialFileWithProgress } from '../../shared/apiClient.js';
import { normalizeImageFile } from './model.js';

/** A picture made or fetched by the editor goes the same way as a chosen file: the record, the bytes, the check. */
export async function uploadPicture(lessonId: string, picture: File, signal?: AbortSignal): Promise<LongreadFile> {
  const file = await normalizeImageFile(picture);
  const created = (await createLongreadFiles(lessonId, [{ fileName: file.name, mimeType: file.type, sizeBytes: file.size }]))[0]!;
  const path = `${longreadPath(lessonId)}/files/${encodeURIComponent(created.id)}`;
  await uploadMaterialFileWithProgress(created.id, file, () => undefined, { buffered: `${path}/content`, multipart: `${path}/multipart` }, signal ?? new AbortController().signal);
  window.dispatchEvent(new CustomEvent('longread-files-updated', { detail: { lessonId } }));
  return created;
}
