import { listCourses } from '../shared/api/courses.js';
import { getMaterialDownloadUrl, getOpenMaterialDownloadUrl, listCourseMaterials, listOpenMaterials } from '../shared/api/materials.js';
import type { PortalMaterial } from '../shared/api/types.js';

/** The materials of the courses the person is on. */
async function courseMaterials(): Promise<PortalMaterial[]> {
  const courses = await listCourses({ page: 1, pageSize: 100 });
  const lists = await Promise.all(courses.items.map((course) => listCourseMaterials(course.id).catch(() => [])));
  return lists.flat().filter((material) => material.status !== 'archived');
}

/** Everything the person may open, each once: their courses first, then the rest of the library that is not closed to them. */
export async function loadPortalMaterials(): Promise<PortalMaterial[]> {
  const [own, open] = await Promise.all([
    courseMaterials().catch((): PortalMaterial[] => []),
    listOpenMaterials().then((items) => items.map((item) => ({ ...item, fromLibrary: true }))).catch((): PortalMaterial[] => []),
  ]);
  const seen = new Map<string, PortalMaterial>();
  for (const material of own) seen.set(material.id, material);
  // The library knows whether there is a file to give; a material of a course the person is on keeps its own way of opening.
  for (const material of open) seen.set(material.id, seen.has(material.id) ? { ...seen.get(material.id)!, ready: material.ready } : material);
  return [...seen.values()];
}

/** A link opens as it is; a file opens by a short-lived address, in a tab made at the click so the browser does not stop it. */
export async function openMaterial(material: PortalMaterial) {
  if (material.kind === 'link' && material.fileUrl) { window.open(material.fileUrl, '_blank', 'noopener,noreferrer'); return; }
  const tab = window.open('', '_blank');
  if (tab) tab.opener = null;
  try {
    const { url } = await (material.fromLibrary ? getOpenMaterialDownloadUrl(material.id) : getMaterialDownloadUrl(material.id));
    if (tab) tab.location.href = url; else window.open(url, '_blank', 'noopener');
  } catch (error) {
    tab?.close();
    throw error;
  }
}
