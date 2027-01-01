import { Controller, Get, Post, Req, UseGuards } from '@nestjs/common';

import { AuditLogService } from '../audit-log/public.js';
import { AuthGuard, RequiresConfirmation, Roles, RolesGuard, rolePolicies } from '../auth/public.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import { MaterialStorageLifecycleService } from '../course-materials/public.js';

/** Stage 28.20: the files of one organization compared with its storage, beside the failed background jobs. */
@Controller('background-jobs/storage')
@UseGuards(AuthGuard, RolesGuard)
export class StorageCheckController {
  constructor(
    private readonly storage: MaterialStorageLifecycleService,
    private readonly auditLog: AuditLogService,
  ) {}

  @Get()
  @Roles(...rolePolicies.backgroundJobs)
  report(@Req() request: AuthenticatedRequest) {
    return this.storage.reconcile(request.currentUser!.organizationId);
  }

  /** Deletion cannot be undone, so the person confirms it like other destructive actions. */
  @RequiresConfirmation()
  @Post('cleanup')
  @Roles(...rolePolicies.backgroundJobs)
  async cleanup(@Req() request: AuthenticatedRequest) {
    const { id: actorId, organizationId } = request.currentUser!;
    const result = await this.storage.reconcile(organizationId, { apply: true });
    await this.auditLog.record({
      organizationId,
      actorId,
      action: 'material_storage.cleaned',
      targetType: 'material_storage',
      summary: `Deleted ${result.deleted} stored files that no material names`,
      metadata: { deleted: result.deleted, orphans: result.orphans },
    });
    return result;
  }
}
