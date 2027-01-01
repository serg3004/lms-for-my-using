import { CanActivate, ExecutionContext, ForbiddenException, Injectable, NotFoundException, UseGuards } from '@nestjs/common';

import { codedError } from '../../common/coded-error.js';
import { PrismaService } from '../../database/prisma.service.js';
import type { AuthenticatedRequest } from '../auth/public.js';

/**
 * «Модуль включён для этой организации» of the workplace checks (`ChecklistWorkplaceSettings.moduleEnabled`). Switched
 * off, no check is scheduled, changed or conducted and no reminder goes out; finished checks, reports and exports stay
 * readable, and a check can still be cancelled or deleted. An organization without a settings row has it switched on.
 */
export async function workplaceChecksOn(prisma: Pick<PrismaService, 'checklistWorkplaceSettings'>, organizationId: string): Promise<boolean> {
  const row = await prisma.checklistWorkplaceSettings.findUnique({ where: { organizationId }, select: { moduleEnabled: true } });
  return row?.moduleEnabled !== false;
}

async function assertWorkplaceChecksOn(prisma: Pick<PrismaService, 'checklistWorkplaceSettings'>, organizationId: string): Promise<void> {
  if (await workplaceChecksOn(prisma, organizationId)) return;
  throw new ForbiddenException(codedError('FORBIDDEN', 'workplace_checks_off', 'Workplace checks are switched off for this organization'));
}

/** The answers of a session are written by its observer only, and only while the module is on. */
export async function assertSessionWritable(
  prisma: Pick<PrismaService, 'checklistWorkplaceSettings'>,
  session: { observerId: string; deletedAt: Date | null },
  organizationId: string,
  requesterId: string,
): Promise<void> {
  if (session.deletedAt !== null || session.observerId !== requesterId) throw new NotFoundException('Checklist session not found');
  await assertWorkplaceChecksOn(prisma, organizationId);
}

@Injectable()
export class WorkplaceChecksGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const user = context.switchToHttp().getRequest<AuthenticatedRequest>().currentUser;
    // Without a person the sign-in guard of the controller has already refused.
    if (user) await assertWorkplaceChecksOn(this.prisma, user.organizationId);
    return true;
  }
}

/** For a route that schedules, changes or conducts a workplace check. */
export const NeedsWorkplaceChecks = () => UseGuards(WorkplaceChecksGuard);
