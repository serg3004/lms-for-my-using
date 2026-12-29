import { apiDownloadRequest, apiRequest } from '../apiClient.js';

/** Stage 28.10: the own certificate form and the check of a certificate by its number. */
export type CertificateDesign = {
  title?: string; lead?: string; action?: string; signerName?: string; signerTitle?: string; accent?: string; logo?: string; signature?: string;
};

export type CertificateCheck =
  | { found: false }
  | { found: true; code: string; holder: string; course: string; longread?: true; organization: string; issuedAt: string; validUntil: string | null; status: 'valid' | 'expired' | 'revoked' };

export const getCertificateDesign = () => apiRequest<CertificateDesign>('/certificates/design');
export const saveCertificateDesign = (design: CertificateDesign) => apiRequest<CertificateDesign>('/certificates/design', { method: 'PUT', body: JSON.stringify(design) });
export const previewCertificateDesign = (design: CertificateDesign) => apiDownloadRequest('/certificates/design/preview', undefined, { method: 'POST', body: JSON.stringify(design) });
export const checkCertificate = (code: string) => apiRequest<CertificateCheck>('/certificate-check', { method: 'POST', body: JSON.stringify({ code }) });
