import { apiRequest } from '../apiClient.js';

import type { PaginatedResponse } from './types.js';

const auditLogPath = '/audit-log';

export type AuditLogActor = { id: string; firstName: string; lastName: string; email: string } | null;

export type AuditLogEntry = {
  id: string;
  organizationId: string;
  actorId: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  summary: string;
  /** The name of the changed object, when it still has one. */
  targetName?: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
  ipMasked?: string | null;
  actor: AuditLogActor;
};

export type AuditLogQuery = {
  page?: number;
  pageSize?: number;
  action?: string;
  targetType?: string;
  actorId?: string;
  q?: string;
  from?: string;
  to?: string;
};

export type AuditLogFilterOptions = {
  actions: string[];
  targetTypes: string[];
  actors: Array<{ id: string; name: string }>;
};

function queryString(params?: AuditLogQuery) {
  const entries = Object.entries(params ?? {}).filter(([, value]) => value !== undefined && value !== '');
  return entries.length ? `?${new URLSearchParams(Object.fromEntries(entries.map(([k, v]) => [k, String(v)]))).toString()}` : '';
}

export function listAuditLog(params?: AuditLogQuery) {
  return apiRequest<PaginatedResponse<AuditLogEntry>>(`${auditLogPath}${queryString(params)}`);
}

/** Stage 27.19: up to 5000 records that match the filters, for a file. */
export function exportAuditLog(params?: Omit<AuditLogQuery, 'page' | 'pageSize'>) {
  return apiRequest<{ items: AuditLogEntry[] }>(`${auditLogPath}/export${queryString(params)}`);
}

export function getAuditLogFilterOptions() {
  return apiRequest<AuditLogFilterOptions>(`${auditLogPath}/filter-options`);
}
