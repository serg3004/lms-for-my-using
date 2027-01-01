import { apiRequest } from '../apiClient.js';

export const MATERIAL_TYPES = ['pdf', 'doc', 'xls', 'ppt', 'img', 'video', 'zip', 'link'] as const;
export type MaterialType = (typeof MATERIAL_TYPES)[number];
export type MaterialSummary = { total: number; archived: number; types: Record<MaterialType, number> };

/** PR 582: a material of the library: it may belong to no course and be connected to several. */
/** The check of the uploaded file; both are empty for a link and for a material without a file. */
export type FileCheck = { scanStatus?: 'pending' | 'scanning' | 'available' | 'rejected' | null; scanReason?: string | null };

export type LibraryMaterial = FileCheck & {
  id: string;
  title: string;
  kind: 'file' | 'link';
  /** Stage 28.3: the kind of the chips (the server sorts it by the ending of the file name). */
  type: MaterialType;
  description: string | null;
  fileUrl: string | null;
  fileName: string | null;
  sizeBytes: number | null;
  status: string;
  createdAt: string;
  courseId: string | null;
  folderId: string | null;
  usedIn: { courseId: string; courseTitle: string }[];
};

export type MaterialPlace = { courseId: string; courseTitle: string; lessonId: string | null; lessonTitle: string | null; own: boolean };

export function listMaterialLibrary(folderId?: string | 'root') {
  return apiRequest<LibraryMaterial[]>(`/material-library${folderId ? `?folderId=${encodeURIComponent(folderId)}` : ''}`);
}

export function createLibraryMaterial(input: { title: string; kind: 'file' | 'link'; fileUrl?: string; fileName?: string; description?: string; folderId?: string | null }) {
  return apiRequest<LibraryMaterial>('/material-library', { method: 'POST', body: JSON.stringify(input) });
}

export function getMaterialUsage(materialId: string) {
  return apiRequest<{ places: MaterialPlace[] }>(`/materials/${encodeURIComponent(materialId)}/usage`);
}

export function connectMaterial(courseId: string, materialId: string, lessonId: string | null) {
  return apiRequest<unknown>(`/courses/${encodeURIComponent(courseId)}/materials/connect`, { method: 'POST', body: JSON.stringify({ materialId, lessonId }) });
}

export function disconnectMaterial(courseId: string, materialId: string) {
  return apiRequest<unknown>(`/courses/${encodeURIComponent(courseId)}/materials/${encodeURIComponent(materialId)}/connection`, { method: 'DELETE' });
}

export function getMaterialSummary() {
  return apiRequest<MaterialSummary>('/material-library/summary');
}

export function updateMaterial(materialId: string, input: { title?: string; fileUrl?: string | null; description?: string | null }) {
  return apiRequest<unknown>(`/materials/${encodeURIComponent(materialId)}`, { method: 'PATCH', body: JSON.stringify(input) });
}

export function setMaterialStatus(materialId: string, status: 'active' | 'archived') {
  return apiRequest<unknown>(`/materials/${encodeURIComponent(materialId)}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
}
