import { jest } from '@jest/globals';
import { ConflictException, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service.js';
import { AssignmentsService } from './assignments.service.js';
import { createAssignmentSchema, updateAssignmentStatusSchema } from './assignments.schemas.js';

describe('Assignments validation', () => {
  it('accepts valid assignment input for user target', () => {
    const input = createAssignmentSchema.parse({
      organizationId: '11111111-1111-1111-1111-111111111111',
      courseId: '22222222-2222-2222-2222-222222222222',
      userId: '33333333-3333-3333-3333-333333333333',
    });

    expect(input).toEqual({
      organizationId: '11111111-1111-1111-1111-111111111111',
      courseId: '22222222-2222-2222-2222-222222222222',
      userId: '33333333-3333-3333-3333-333333333333',
      status: 'assigned',
      includeDescendants: false,
    });
  });

  it('accepts valid assignment input for department target with includeDescendants', () => {
    const input = createAssignmentSchema.parse({
      organizationId: '11111111-1111-1111-1111-111111111111',
      courseId: '22222222-2222-2222-2222-222222222222',
      departmentId: '55555555-5555-5555-5555-555555555555',
      includeDescendants: true,
    });

    expect(input.departmentId).toBe('55555555-5555-5555-5555-555555555555');
    expect(input.includeDescendants).toBe(true);
  });

  it('accepts valid assignment input for group target with due date', () => {
    const input = createAssignmentSchema.parse({
      organizationId: '11111111-1111-1111-1111-111111111111',
      courseId: '22222222-2222-2222-2222-222222222222',
      groupId: '44444444-4444-4444-4444-444444444444',
      dueAt: '2026-06-01T09:00:00.000Z',
    });

    expect(input.groupId).toBe('44444444-4444-4444-4444-444444444444');
    expect(input.dueAt).toEqual(new Date('2026-06-01T09:00:00.000Z'));
  });

  it('rejects assignment input without target', () => {
    expect(() =>
      createAssignmentSchema.parse({
        organizationId: '11111111-1111-1111-1111-111111111111',
        courseId: '22222222-2222-2222-2222-222222222222',
      }),
    ).toThrow();
  });

  it('rejects assignment input with both targets', () => {
    expect(() =>
      createAssignmentSchema.parse({
        organizationId: '11111111-1111-1111-1111-111111111111',
        courseId: '22222222-2222-2222-2222-222222222222',
        userId: '33333333-3333-3333-3333-333333333333',
        groupId: '44444444-4444-4444-4444-444444444444',
      }),
    ).toThrow();
  });

  it('rejects assignment input with all three targets', () => {
    expect(() =>
      createAssignmentSchema.parse({
        organizationId: '11111111-1111-1111-1111-111111111111',
        courseId: '22222222-2222-2222-2222-222222222222',
        userId: '33333333-3333-3333-3333-333333333333',
        groupId: '44444444-4444-4444-4444-444444444444',
        departmentId: '55555555-5555-5555-5555-555555555555',
      }),
    ).toThrow();
  });

  it('rejects includeDescendants without a departmentId target', () => {
    expect(() =>
      createAssignmentSchema.parse({
        organizationId: '11111111-1111-1111-1111-111111111111',
        courseId: '22222222-2222-2222-2222-222222222222',
        userId: '33333333-3333-3333-3333-333333333333',
        includeDescendants: true,
      }),
    ).toThrow();
  });
});

describe('updateAssignmentStatusSchema', () => {
  it('accepts valid status', () => {
    expect(updateAssignmentStatusSchema.parse({ status: 'completed' })).toEqual({ status: 'completed' });
  });

  it('rejects unknown status', () => {
    expect(() => updateAssignmentStatusSchema.parse({ status: 'active' })).toThrow();
  });
});

describe('AssignmentsService createAssignment — group targeting', () => {
  const organizationId = '11111111-1111-1111-1111-111111111111';
  const courseId = '22222222-2222-2222-2222-222222222222';
  const groupId = '44444444-4444-4444-4444-444444444444';

  function buildService(groupStatus: 'active' | 'archived' | null) {
    const created = { id: 'assignment-1' };
    const prisma = {
      course: { findFirst: async () => ({ id: courseId }) },
      group: { findFirst: async () => (groupStatus ? { id: groupId, status: groupStatus } : null) },
      assignment: { create: async () => created },
    } as unknown as PrismaService;

    return new AssignmentsService(prisma);
  }

  const input = createAssignmentSchema.parse({ organizationId, courseId, groupId });

  it('rejects assigning a course to an archived group', async () => {
    const service = buildService('archived');

    await expect(service.createAssignment(input)).rejects.toBeInstanceOf(ConflictException);
  });

  it('creates the assignment when the group is active', async () => {
    const service = buildService('active');

    await expect(service.createAssignment(input)).resolves.toMatchObject({ id: 'assignment-1' });
  });

  it('still throws NotFoundException when the group does not exist', async () => {
    const service = buildService(null);

    await expect(service.createAssignment(input)).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('AssignmentsService createAssignment — department targeting', () => {
  const organizationId = '11111111-1111-1111-1111-111111111111';
  const courseId = '22222222-2222-2222-2222-222222222222';
  const departmentId = '55555555-5555-5555-5555-555555555555';

  function buildService(departmentStatus: 'active' | 'archived' | null) {
    const created = { id: 'assignment-1' };
    const prisma = {
      course: { findFirst: async () => ({ id: courseId }) },
      department: { findFirst: async () => (departmentStatus ? { id: departmentId, status: departmentStatus } : null) },
      assignment: { create: async () => created },
    } as unknown as PrismaService;

    return new AssignmentsService(prisma);
  }

  const input = createAssignmentSchema.parse({ organizationId, courseId, departmentId, includeDescendants: true });

  it('rejects assigning a course to an archived department', async () => {
    const service = buildService('archived');

    await expect(service.createAssignment(input)).rejects.toBeInstanceOf(ConflictException);
  });

  it('creates the assignment when the department is active', async () => {
    const service = buildService('active');

    await expect(service.createAssignment(input)).resolves.toMatchObject({ id: 'assignment-1' });
  });

  it('throws NotFoundException when the department does not exist', async () => {
    const service = buildService(null);

    await expect(service.createAssignment(input)).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('AssignmentsService stage 27.10 — due date, reminders and deletion', () => {
  const organizationId = '11111111-1111-1111-1111-111111111111';
  const actor = { id: 'admin-1', organizationId, roles: ['admin'] } as never;

  function build(found: { id: string; status: string; dueAt?: Date | null; userId?: string | null } | null) {
    const update = jest.fn(async () => ({ id: 'assignment-1' }));
    const createMany = jest.fn(async () => ({ count: 1 }));
    const record = jest.fn(async () => undefined);
    const prisma = {
      assignment: {
        findFirst: jest.fn(async () => (found ? { ...found, userId: found.userId ?? 'user-1', course: { title: 'Safety' }, group: null } : null)),
        findMany: jest.fn(async () => (found ? [{ id: found.id, userId: found.userId ?? 'user-1', course: { title: 'Safety' }, group: null }] : [])),
        update,
      },
      notification: { createMany },
    } as unknown as PrismaService;
    const service = new AssignmentsService(prisma, { record } as never);
    return { service, update, createMany, record };
  }

  it('moves the due date of an open assignment and writes the audit', async () => {
    const { service, update, record, createMany } = build({ id: 'assignment-1', status: 'assigned', dueAt: null });
    const dueAt = new Date('2027-01-10T00:00:00.000Z');

    await service.updateAssignmentDue('assignment-1', actor, dueAt);

    expect(update).toHaveBeenCalledWith(expect.objectContaining({ data: { dueAt, dueSoonNotifiedAt: null } }));
    expect(record).toHaveBeenCalledWith(expect.objectContaining({ action: 'assignment.due_changed' }));
    expect(createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ userId: 'user-1', type: 'assignment_due_changed', data: expect.objectContaining({ dueDate: '2027-01-10' }) })],
    });
  });

  it('refuses to move the due date of a completed assignment', async () => {
    const { service, update } = build({ id: 'assignment-1', status: 'completed' });

    await expect(service.updateAssignmentDue('assignment-1', actor, new Date())).rejects.toBeInstanceOf(ConflictException);
    expect(update).not.toHaveBeenCalled();
  });

  it('answers not found for a missing assignment on due date and deletion', async () => {
    const { service } = build(null);

    await expect(service.updateAssignmentDue('x', actor, null)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.deleteAssignment('x', actor)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('deletes by setting deletedAt and writes the audit', async () => {
    const { service, update, record } = build({ id: 'assignment-1', status: 'assigned' });

    await expect(service.deleteAssignment('assignment-1', actor)).resolves.toEqual({ id: 'assignment-1', deleted: true });
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ data: { deletedAt: expect.any(Date) } }));
    expect(record).toHaveBeenCalledWith(expect.objectContaining({ action: 'assignment.deleted' }));
  });

  it('sends a reminder to the learner and reports ids that do not apply', async () => {
    const { service, createMany } = build({ id: 'assignment-1', status: 'assigned', userId: 'user-1' });

    const result = await service.sendReminders(actor, ['assignment-1', 'other']);

    expect(result.sent).toBe(1);
    expect(result.failed).toBe(1);
    expect(createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ userId: 'user-1', type: 'assignment_reminder', link: '/learn/assignments/assignment-1' })],
    });
  });
});
