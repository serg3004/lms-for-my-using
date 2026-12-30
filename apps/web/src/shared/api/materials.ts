import { apiRequest } from '../apiClient.js';

import type { CourseMaterialSummary, PortalMaterial } from './types.js';

export function getCourseMaterialsPath(courseId: string) {
  return `/courses/${encodeURIComponent(courseId)}/materials`;
}

export function listCourseMaterials(courseId: string) {
  return apiRequest<CourseMaterialSummary[]>(getCourseMaterialsPath(courseId));
}

export function getMaterialDownloadUrl(materialId: string) {
  return apiRequest<{ url: string; expiresIn: number | null }>(
    `/materials/${encodeURIComponent(materialId)}/download`,
  );
}

/** Plan 28.12: the whole library open to the person, for the «Материалы» page of the portal. */
export function listOpenMaterials() {
  return apiRequest<PortalMaterial[]>('/open-materials');
}

export function getOpenMaterialDownloadUrl(materialId: string) {
  return apiRequest<{ url: string; expiresIn: number | null }>(`/open-materials/${encodeURIComponent(materialId)}/download`);
}
