import { jest } from '@jest/globals';

import type { PrismaService } from '../../database/prisma.service.js';
import { certificateDesignSchema, CERTIFICATE_IMAGE_LIMIT } from './certificate-design.js';
import { CertificateFormService } from './certificate-form.service.js';

const row = {
  id: '123e4567-e89b-12d3-a456-426614174000', status: 'issued', issuedAt: new Date('2026-01-01T00:00:00Z'), validUntil: null as Date | null,
  organization: { name: 'Академия' }, course: { title: 'Безопасность' }, user: { firstName: 'Анна', lastName: 'Иванова' },
};

function service(found: typeof row | null) {
  const findFirst = jest.fn<(query: unknown) => Promise<typeof row | null>>().mockResolvedValue(found);
  return { findFirst, forms: new CertificateFormService({ certificate: { findFirst } } as unknown as PrismaService) };
}

describe('certificate check by number', () => {
  it('finds the certificate by the ten letters of its number and answers only what is printed on it', async () => {
    const { forms, findFirst } = service(row);
    await expect(forms.verify(' lms-123e4567e8 ')).resolves.toEqual({
      found: true, code: 'LMS-123E4567E8', holder: 'Анна Иванова', course: 'Безопасность', organization: 'Академия',
      issuedAt: row.issuedAt, validUntil: null, status: 'valid',
    });
    expect(findFirst.mock.calls[0]![0]).toMatchObject({ where: { id: { gte: '123e4567-e800-0000-0000-000000000000', lte: '123e4567-e8ff-ffff-ffff-ffffffffffff' }, deletedAt: null } });
  });

  it('says revoked and expired', async () => {
    await expect(service({ ...row, status: 'revoked' }).forms.verify('LMS-123E4567E8')).resolves.toMatchObject({ status: 'revoked' });
    await expect(service({ ...row, validUntil: new Date('2020-01-01T00:00:00Z') }).forms.verify('LMS-123E4567E8')).resolves.toMatchObject({ status: 'expired' });
  });

  it('does not query for a number of the wrong shape, and says nothing about an unknown one', async () => {
    const wrong = service(row);
    await expect(wrong.forms.verify('LMS-123')).resolves.toEqual({ found: false });
    await expect(wrong.forms.verify("LMS-123E4567E8' OR 1=1")).resolves.toEqual({ found: false });
    expect(wrong.findFirst).not.toHaveBeenCalled();
    await expect(service(null).forms.verify('LMS-0000000000')).resolves.toEqual({ found: false });
  });

  it('accepts small PNG and JPEG pictures only', () => {
    expect(certificateDesignSchema.safeParse({ logo: 'data:image/png;base64,iVBORw0KGgo=' }).success).toBe(true);
    expect(certificateDesignSchema.safeParse({ logo: 'data:image/svg+xml;base64,PHN2Zz4=' }).success).toBe(false);
    expect(certificateDesignSchema.safeParse({ logo: 'https://example.invalid/logo.png' }).success).toBe(false);
    expect(certificateDesignSchema.safeParse({ signature: `data:image/png;base64,${'A'.repeat(CERTIFICATE_IMAGE_LIMIT)}` }).success).toBe(false);
  });
});
