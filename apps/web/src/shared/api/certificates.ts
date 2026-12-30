import { ApiClientError, apiDownloadRequest, apiRequest } from '../apiClient.js';
import { saveFile } from '../saveFile.js';

import type { CertificateSummary, PaginatedResponse } from './types.js';

/** Plan 28.3: the certificates list with the number of certificates of each tab. */
export type CertificateListResponse = PaginatedResponse<CertificateSummary> & { counts?: { all: number; valid: number; soon: number; expired: number } };

const certificatesPath = '/certificates';

export function getCertificatePath(certificateId: string) {
  return `${certificatesPath}/${encodeURIComponent(certificateId)}`;
}

export function getCertificatePdfPath(certificateId: string) {
  return `/api/v1${getCertificatePath(certificateId)}/pdf`;
}

/** Plan 28.12: the PDF is fetched like any other call, so the portal gets the person's own certificate. */
export async function downloadCertificatePdf(certificateId: string) {
  const { blob, filename } = await apiDownloadRequest(`${getCertificatePath(certificateId)}/pdf`);
  saveFile(blob, filename ?? `certificate-${certificateId}.pdf`);
}

export type CertificateListParams = { page?: number; pageSize?: number; standing?: 'valid' | 'soon' | 'expired'; q?: string; /** Stage 28.5: the results page asks for the certificates an instructor or a mentor may see. */ view?: 'staff' };

export function listCertificates(params?: CertificateListParams) {
  const entries = Object.entries(params ?? {}).filter(([, value]) => value !== undefined && value !== '');
  const qs = entries.length ? `?${new URLSearchParams(entries.map(([key, value]) => [key, String(value)])).toString()}` : '';
  return apiRequest<CertificateListResponse>(`${certificatesPath}${qs}`);
}

/** Plan 28.3: reminds everyone whose certificate ends within 30 days or has ended. */
export function remindExpiringCertificates() {
  return apiRequest<{ notified: number; candidates: number }>(`${certificatesPath}/expiry-reminders`, { method: 'POST' });
}

/** Plan 28.3: «Отозвать» in the window of a certificate. */
export function revokeCertificate(certificateId: string) {
  return apiRequest<{ revoked: boolean }>(`${getCertificatePath(certificateId)}/revoke`, { method: 'POST' });
}

/** Plan 28.3: «Назначить повторно»: a repeat pass of the course for the holder (`created: false` when it is already assigned). */
export function reassignCertificate(certificateId: string) {
  return apiRequest<{ created: boolean }>(`${getCertificatePath(certificateId)}/reassign`, { method: 'POST' });
}

export function getCertificate(certificateId: string) {
  return apiRequest<CertificateSummary>(getCertificatePath(certificateId));
}

export async function issueCertificate(input: {
  organizationId: string;
  courseId: string;
  userId: string;
  assessmentAttemptId?: string;
}) {
  const result = await listCertificates({ pageSize: 200 });
  const certificate = result.items.find((item: CertificateSummary) => item.assessmentAttemptId === input.assessmentAttemptId);

  if (certificate) {
    return certificate;
  }

  throw new ApiClientError('Certificate not found', 404);
}
