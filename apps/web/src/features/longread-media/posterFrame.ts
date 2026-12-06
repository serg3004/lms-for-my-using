import { createLongreadFiles, getLongreadFileUrl, longreadPath } from '../../shared/api/longreads.js';
import { uploadMaterialFileWithProgress } from '../../shared/apiClient.js';

/** PR 636: takes one frame of an uploaded video (about a second in) and uploads it as the poster picture of the same longread. */
export async function uploadPosterFrame(lessonId: string, videoFileId: string): Promise<string> {
  const link = await getLongreadFileUrl(lessonId, videoFileId, null);
  const video = document.createElement('video');
  video.crossOrigin = 'anonymous'; video.muted = true; video.preload = 'auto'; video.playsInline = true; video.src = link.url;
  const blob = await new Promise<Blob>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), 20_000);
    const fail = () => { clearTimeout(timer); reject(new Error('video')); };
    video.addEventListener('error', fail, { once: true });
    video.addEventListener('loadedmetadata', () => { video.currentTime = Math.min(1, (video.duration || 2) / 2); }, { once: true });
    video.addEventListener('seeked', () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = video.videoWidth || 1280; canvas.height = video.videoHeight || 720;
        canvas.getContext('2d')!.drawImage(video, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((result) => { clearTimeout(timer); if (result) resolve(result); else reject(new Error('frame')); }, 'image/jpeg', 0.85);
      } catch { clearTimeout(timer); reject(new Error('frame')); }
    }, { once: true });
  });
  const file = new File([blob], 'poster.jpg', { type: 'image/jpeg' });
  const [created] = await createLongreadFiles(lessonId, [{ fileName: file.name, mimeType: file.type, sizeBytes: file.size }]);
  const path = `${longreadPath(lessonId)}/files/${encodeURIComponent(created!.id)}`;
  await uploadMaterialFileWithProgress(created!.id, file, () => undefined, { buffered: `${path}/content`, multipart: `${path}/multipart` });
  window.dispatchEvent(new CustomEvent('longread-files-updated', { detail: { lessonId } }));
  return created!.id;
}
