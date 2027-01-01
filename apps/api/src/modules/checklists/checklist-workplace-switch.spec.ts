import 'reflect-metadata';

import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { GUARDS_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { jest } from '@jest/globals';

import type { PrismaService } from '../../database/prisma.service.js';
import { assertSessionWritable, WorkplaceChecksGuard, workplaceChecksOn } from './checklist-workplace-switch.js';
import { ChecklistsController } from './checklists.controller.js';

const organizationId = '11111111-1111-4111-8111-111111111111';
const prismaWith = (row: { moduleEnabled: boolean } | null) =>
  ({ checklistWorkplaceSettings: { findUnique: jest.fn(async () => row) } }) as unknown as PrismaService;
const session = { observerId: 'observer', deletedAt: null };
const refusedAsOff = { response: { error: { code: 'FORBIDDEN', details: [{ code: 'workplace_checks_off' }] } } };

/** What stays possible with the module off: reading history and tidying up. Every other session route is refused. */
const OPEN_WHEN_OFF = [
  'listSessions', 'listOwnSessions', 'exportSessions', 'exportSessionSummary', 'listSessionParticipants', 'getSession', 'getSessionReport',
  'downloadSessionReportPdf', 'getConductSession', 'listSessionEvents', 'deleteSession', 'messageSessionParticipant', 'transitionCancel',
  'listLocationCaptures', 'recalculateScore', 'listScoreRevisions',
];

describe('workplace checks switch', () => {
  it('is on without a settings row and follows the row otherwise', async () => {
    await expect(workplaceChecksOn(prismaWith(null), organizationId)).resolves.toBe(true);
    await expect(workplaceChecksOn(prismaWith({ moduleEnabled: true }), organizationId)).resolves.toBe(true);
    await expect(workplaceChecksOn(prismaWith({ moduleEnabled: false }), organizationId)).resolves.toBe(false);
  });

  it('lets only the observer write the answers of a session, and only while it is on', async () => {
    await expect(assertSessionWritable(prismaWith(null), session, organizationId, 'observer')).resolves.toBeUndefined();
    await expect(assertSessionWritable(prismaWith(null), session, organizationId, 'somebody')).rejects.toBeInstanceOf(NotFoundException);
    await expect(assertSessionWritable(prismaWith(null), { ...session, deletedAt: new Date() }, organizationId, 'observer')).rejects.toBeInstanceOf(NotFoundException);
    await expect(assertSessionWritable(prismaWith({ moduleEnabled: false }), session, organizationId, 'observer')).rejects.toMatchObject(refusedAsOff);
  });

  it('refuses a marked route for an organization that switched it off', async () => {
    const context = (user?: { organizationId: string }) => ({ switchToHttp: () => ({ getRequest: () => ({ currentUser: user }) }) }) as never;
    await expect(new WorkplaceChecksGuard(prismaWith(null)).canActivate(context({ organizationId }))).resolves.toBe(true);
    await expect(new WorkplaceChecksGuard(prismaWith({ moduleEnabled: false })).canActivate(context())).resolves.toBe(true);
    const refused = new WorkplaceChecksGuard(prismaWith({ moduleEnabled: false })).canActivate(context({ organizationId }));
    await expect(refused).rejects.toBeInstanceOf(ForbiddenException);
    await expect(refused).rejects.toMatchObject(refusedAsOff);
  });

  it('marks every route of a session as refused or as open when off, so a new one cannot be forgotten', () => {
    const methods = ChecklistsController.prototype as unknown as Record<string, object>;
    const sessionRoutes = Object.getOwnPropertyNames(methods)
      .filter((name) => String(Reflect.getMetadata(PATH_METADATA, methods[name]!) ?? '').startsWith('checklist-sessions'));
    const marked = sessionRoutes.filter((name) => (Reflect.getMetadata(GUARDS_METADATA, methods[name]!) as unknown[] | undefined)?.includes(WorkplaceChecksGuard));

    expect(sessionRoutes.filter((name) => !marked.includes(name)).sort()).toEqual([...OPEN_WHEN_OFF].sort());
    expect(marked).toHaveLength(14);
  });
});
