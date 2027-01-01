import { Controller, Delete, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { z } from 'zod';

import { AuthGuard, Roles, RolesGuard, rolePolicies } from '../auth/public.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import { JobMonitorService } from './job-monitor.service.js';

const jobParams = z.object({ source: z.enum(['queue', 'outbox']), id: z.string().min(1).max(200) });

@Controller('background-jobs')
@UseGuards(AuthGuard, RolesGuard)
export class JobMonitorController {
  constructor(private readonly monitor: JobMonitorService) {}

  @Get()
  @Roles(...rolePolicies.backgroundJobs)
  overview(@Req() request: AuthenticatedRequest) {
    return this.monitor.overview(request.currentUser!.organizationId);
  }

  @Post(':source/:id/retry')
  @Roles(...rolePolicies.backgroundJobs)
  retry(@Req() request: AuthenticatedRequest, @Param() params: unknown) {
    const { source, id } = jobParams.parse(params);
    return this.monitor.retry(source, id, request.currentUser!);
  }

  @Delete(':source/:id')
  @Roles(...rolePolicies.backgroundJobs)
  discard(@Req() request: AuthenticatedRequest, @Param() params: unknown) {
    const { source, id } = jobParams.parse(params);
    return this.monitor.discard(source, id, request.currentUser!);
  }
}
