import { jest } from '@jest/globals';

import { issueLongreadCertificate, reopenLongread, withSubject } from './longread-certificate.js';

const holder = { organizationId: 'org', longreadId: 'l', userId: 'u' };
const issued = new Date('2027-01-01T00:00:00Z');
const now = new Date('2027-06-15T00:00:00Z');

function certificates(existing: { id: string; issuedAt: Date; revokedAt: Date | null } | null) {
  return { certificate: { findFirst: jest.fn(async () => existing), createMany: jest.fn<(args: unknown) => Promise<{ count: number }>>(async () => ({ count: 1 })), update: jest.fn(async () => ({})) } };
}

describe('longread certificate', () => {
  it('is issued once, with the chosen validity', async () => {
    const client = certificates(null);
    await issueLongreadCertificate(client as never, { ...holder, months: 12 }, now);
    expect(client.certificate.createMany).toHaveBeenCalledWith({ data: [{ ...holder, status: 'issued', issuedAt: now, validUntil: new Date('2028-06-15T00:00:00Z') }], skipDuplicates: true });
    const unlimited = certificates(null);
    await issueLongreadCertificate(unlimited as never, { ...holder, months: 0 }, now);
    expect(unlimited.certificate.createMany.mock.calls[0]![0]).toMatchObject({ data: [{ validUntil: null }] });
  });

  it('is renewed only by a pass that started after it, also after being revoked', async () => {
    const same = certificates({ id: 'c', issuedAt: issued, revokedAt: null });
    await issueLongreadCertificate(same as never, { ...holder, months: 12 }, now);
    await issueLongreadCertificate(same as never, { ...holder, months: 12, resetAt: issued.getTime() - 1 }, now);
    expect(same.certificate.update).not.toHaveBeenCalled();
    await issueLongreadCertificate(same as never, { ...holder, months: 12, resetAt: issued.getTime() + 1 }, now);
    expect(same.certificate.update).toHaveBeenCalledTimes(1);
    const revoked = certificates({ id: 'c', issuedAt: issued, revokedAt: new Date('2027-03-01T00:00:00Z') });
    await issueLongreadCertificate(revoked as never, { ...holder, months: 0, resetAt: new Date('2027-02-01T00:00:00Z').getTime() }, now);
    expect(revoked.certificate.update).not.toHaveBeenCalled();
  });

  it('reopens a finished reading once and tells the reader', async () => {
    const readings = { updateMany: jest.fn<(args: unknown) => Promise<{ count: number }>>(async () => ({ count: 1 })) };
    const notification = { create: jest.fn<(args: unknown) => Promise<object>>(async () => ({})) };
    const client = { longread: { findFirst: jest.fn(async () => ({ title: 'Safety' })) }, longreadReading: readings, notification };
    await expect(reopenLongread(client as never, holder, issued)).resolves.toBe(true);
    expect(readings.updateMany.mock.calls[0]![0]).toMatchObject({ where: { ...holder, status: 'completed', completedAt: { lte: issued } }, data: { status: 'in_progress', completedAt: null } });
    expect(notification.create.mock.calls[0]![0]).toMatchObject({ data: { type: 'longread_reset', link: '/learn/longreads/l' } });
    readings.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(reopenLongread(client as never, holder)).resolves.toBe(false);
    expect(notification.create).toHaveBeenCalledTimes(1);
  });

  it('shows a longread in the place of the course', () => {
    expect(withSubject({ id: 'c', course: null, longread: { id: 'l', title: 'Safety' } })).toEqual({ id: 'c', course: { id: 'l', title: 'Safety' } });
  });
});
