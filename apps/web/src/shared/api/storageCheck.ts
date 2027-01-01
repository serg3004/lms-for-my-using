import { apiRequest } from '../apiClient.js';

const path = '/background-jobs/storage';

export type StorageReport = {
  retentionDays: number;
  checked: number;
  orphans: number;
  deleted: number;
  missing: { id: string; title: string }[];
  missingCount: number;
};

export function getStorageReport() {
  return apiRequest<StorageReport>(path);
}

export function cleanUpStorage() {
  return apiRequest<StorageReport>(`${path}/cleanup`, { method: 'POST' });
}
