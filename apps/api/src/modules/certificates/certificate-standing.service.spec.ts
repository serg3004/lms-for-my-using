import { jest } from '@jest/globals';

import { certificateListQuerySchema, CertificateStandingService } from './certificate-standing.service.js';

const organizationId = '11111111-1111-1111-1111-111111111111';
const actor = { id: '99999999-9999-9999-9999-999999999999', organizationId, roles: ['admin'] as ('admin' | 'learner')[] };

function build(overrides: Record<string, unknown> = {}) {
  const prisma = {
    certificate: { findMany: jest.fn<(...args: unknown[]) => Promise<unknown>>().mockResolvedValue([]), count: jest.fn<(...args: unknown[]) => Promise<unknown>>().mockResolvedValue(0), update: jest.fn<(...args: unknown[]) => Promise<unknown>>().mockResolvedValue({}) },
    notification: { findFirst: jest.fn<(...args: unknown[]) => Promise<unknown>>().mockResolvedValue(null) },
    assignment: { findFirst: jest.fn<(...args: unknown[]) => Promise<unknown>>().mockResolvedValue(null), create: jest.fn<(...args: unknown[]) => Promise<unknown>>().mockResolvedValue({}) },
    progress: { updateMany: jest.fn<(...args: unknown[]) => Promise<unknown>>().mockResolvedValue({ count: 1 }) },
    ...overrides,
  };
  const certificates = { getCertificate: jest.fn<(...args: unknown[]) => Promise<unknown>>() };
  const auditLog = { record: jest.fn<(...args: unknown[]) => Promise<unknown>>().mockResolvedValue(undefined) };
  const service = new CertificateStandingService(prisma as never, certificates as never, undefined, auditLog as never);
  return { service, prisma, certificates, auditLog };
}

describe('CertificateStandingService', () => {
  beforeEach(() => { process.env['LMS_FIXED_NOW'] = '2026-12-15T09:00:00.000Z'; });
  afterEach(() => { delete process.env['LMS_FIXED_NOW']; });

  it('counts the three tabs and the whole list for the same organization', async () => {
    const { service, prisma } = build();
    prisma.certificate.count.mockResolvedValueOnce(2).mockResolvedValueOnce(9).mockResolvedValueOnce(5).mockResolvedValueOnce(3).mockResolvedValueOnce(1);
    const result = await service.list(actor, certificateListQuerySchema.parse({ standing: 'soon' }));
    expect(result.counts).toEqual({ all: 9, valid: 5, soon: 3, expired: 1 });
    expect(result.total).toBe(2);
    const where = prisma.certificate.findMany.mock.calls[0]![0].where;
    expect(JSON.stringify(where)).toContain('2027-01-14T09:00:00.000Z');
  });

  it('shows a learner only their own certificates', async () => {
    const { service, prisma } = build();
    await service.list({ id: actor.id, organizationId, roles: ['learner'] }, certificateListQuerySchema.parse({}));
    expect(JSON.stringify(prisma.certificate.findMany.mock.calls[0]![0].where)).toContain(actor.id);
  });

  it('skips a person who got the same reminder in the last day', async () => {
    const due = (id: string) => ({ id, organizationId, courseId: `course-${id}`, userId: `user-${id}`, validUntil: new Date('2026-12-20T00:00:00.000Z'), course: { title: 'Касса' }, user: { email: `${id}@x.kz`, firstName: 'Иван', locale: 'ru' } });
    const { service, prisma } = build();
    prisma.certificate.findMany.mockResolvedValue([due('a'), due('b')]);
    prisma.notification.findFirst.mockResolvedValue({ id: 'recent' });
    expect(await service.remindAll(organizationId)).toEqual({ notified: 0, candidates: 2 });
    expect(prisma.certificate.update).not.toHaveBeenCalled();
  });

  it('leaves out certificates without an end date when reminding', async () => {
    const { service, prisma } = build();
    prisma.certificate.findMany.mockResolvedValue([{ id: 'a', organizationId, courseId: 'c', userId: 'u', validUntil: null, course: { title: 'Касса' }, user: { email: 'a@x.kz', firstName: 'Иван', locale: 'ru' } }]);
    expect(await service.remindAll(organizationId)).toEqual({ notified: 0, candidates: 1 });
    expect(prisma.notification.findFirst).not.toHaveBeenCalled();
  });

  it('does not add a second open assignment when the course is already assigned', async () => {
    const { service, prisma, certificates } = build();
    certificates.getCertificate.mockResolvedValue({ id: 'c1', organizationId, courseId: 'course', userId: 'user', status: 'issued', validUntil: null });
    prisma.assignment.findFirst.mockResolvedValue({ id: 'open' });
    expect(await service.reassign('c1', actor)).toEqual({ created: false });
    expect(prisma.assignment.create).not.toHaveBeenCalled();
  });

  it('opens a repeat pass and lets the holder start over when the certificate has lapsed', async () => {
    const { service, prisma, certificates } = build();
    certificates.getCertificate.mockResolvedValue({ id: 'c1', organizationId, courseId: 'course', userId: 'user', status: 'issued', validUntil: new Date('2026-12-01T00:00:00.000Z') });
    expect(await service.reassign('c1', actor)).toEqual({ created: true });
    expect(prisma.progress.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { status: 'in_progress', completedAt: null } }));
    const created = prisma.assignment.create.mock.calls[0]![0].data;
    expect(created.source).toBe('recert');
    expect(created.dueAt).toEqual(new Date('2026-12-29T09:00:00.000Z'));
  });

  it('revokes a certificate once and writes it to the audit log', async () => {
    const { service, prisma, certificates, auditLog } = build();
    certificates.getCertificate.mockResolvedValueOnce({ id: 'c1', organizationId, courseId: 'course', userId: 'user', status: 'issued' });
    expect(await service.revoke('c1', actor)).toEqual({ revoked: true });
    expect(prisma.certificate.update).toHaveBeenCalledWith(expect.objectContaining({ data: { status: 'revoked', revokedAt: new Date('2026-12-15T09:00:00.000Z') } }));
    expect(auditLog.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'certificate.revoked' }));
    certificates.getCertificate.mockResolvedValueOnce({ id: 'c1', organizationId, courseId: 'course', userId: 'user', status: 'revoked' });
    expect(await service.revoke('c1', actor)).toEqual({ revoked: false });
    expect(prisma.certificate.update).toHaveBeenCalledTimes(1);
  });
});
