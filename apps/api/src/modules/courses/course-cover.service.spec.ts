import { NotFoundException } from '@nestjs/common';
import { jest } from '@jest/globals';

import type { PrismaService } from '../../database/prisma.service.js';
import type { AuditLogService } from '../audit-log/public.js';
import type { UploadService } from '../upload/public.js';
import { CourseCoverService } from './course-cover.service.js';

const organizationId = '11111111-1111-1111-1111-111111111111';
const courseId = '22222222-2222-2222-2222-222222222222';
const actorId = '33333333-3333-3333-3333-333333333333';

function setup(course: { id: string; title: string; coverObjectKey: string | null } | null) {
  const update = jest.fn(async () => ({ id: courseId, coverUpdatedAt: new Date('2026-12-25T10:00:00Z') }));
  const findFirst = jest.fn(async () => course);
  const deleteObject = jest.fn(async () => undefined);
  const getObjectBytes = jest.fn(async () => Buffer.from('png'));
  const record = jest.fn(async () => undefined);
  const service = new CourseCoverService(
    { course: { findFirst, update } } as unknown as PrismaService,
    { deleteObject, getObjectBytes } as unknown as UploadService,
    { record } as unknown as AuditLogService,
  );
  return { service, update, findFirst, deleteObject, getObjectBytes, record };
}

describe('CourseCoverService (stage 28.4)', () => {
  it('keeps the new picture, removes the previous object from storage and writes the journal', async () => {
    const { service, update, deleteObject, record } = setup({ id: courseId, title: 'Касса', coverObjectKey: 'old/key' });
    const result = await service.replaceCover(courseId, organizationId, actorId, { objectKey: 'new/key', mimeType: 'image/png' });
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ coverObjectKey: 'new/key', coverMimeType: 'image/png' }) }));
    expect(deleteObject).toHaveBeenCalledWith('old/key');
    expect(record).toHaveBeenCalledWith(expect.objectContaining({ action: 'course.updated', metadata: { fields: ['cover'] } }));
    expect(result.id).toBe(courseId);
  });

  it('does not touch storage when there was no previous picture', async () => {
    const { service, deleteObject } = setup({ id: courseId, title: 'Касса', coverObjectKey: null });
    await service.replaceCover(courseId, organizationId, actorId, { objectKey: 'new/key', mimeType: 'image/webp' });
    expect(deleteObject).not.toHaveBeenCalled();
  });

  it('refuses a course of another organization or a deleted one', async () => {
    const { service } = setup(null);
    await expect(service.replaceCover(courseId, organizationId, actorId, { objectKey: 'k', mimeType: 'image/png' })).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.removeCover(courseId, organizationId, actorId)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.getCoverFile(courseId, organizationId, false)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('removes the picture from the course and from storage, and answers quietly when there is none', async () => {
    const withPicture = setup({ id: courseId, title: 'Касса', coverObjectKey: 'old/key' });
    expect(await withPicture.service.removeCover(courseId, organizationId, actorId)).toEqual({ id: courseId, coverUpdatedAt: null });
    expect(withPicture.update).toHaveBeenCalledWith(expect.objectContaining({ data: { coverObjectKey: null, coverMimeType: null, coverUpdatedAt: null } }));
    expect(withPicture.deleteObject).toHaveBeenCalledWith('old/key');
    const without = setup({ id: courseId, title: 'Касса', coverObjectKey: null });
    expect(await without.service.removeCover(courseId, organizationId, actorId)).toEqual({ id: courseId, coverUpdatedAt: null });
    expect(without.update).not.toHaveBeenCalled();
  });

  it('reads the bytes through the server and hides the picture of a draft from a learner', async () => {
    const { service, findFirst } = setup({ id: courseId, title: 'Касса', coverObjectKey: 'k' });
    findFirst.mockResolvedValueOnce({ id: courseId, title: 'Касса', coverObjectKey: 'k', coverMimeType: 'image/jpeg', coverUpdatedAt: new Date(5) } as never);
    const file = await service.getCoverFile(courseId, organizationId, true);
    expect(file).toMatchObject({ mimeType: 'image/jpeg', version: 5 });
    expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ status: { not: 'draft' } }) }));
  });
});
