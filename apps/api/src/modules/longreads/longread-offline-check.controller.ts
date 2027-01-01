import { Body, Controller, HttpCode, Post, Req, UseGuards } from '@nestjs/common';
import { z } from 'zod';

import { AuthGuard, Roles, RolesGuard, rolePolicies, type AuthenticatedRequest } from '../auth/public.js';
import { LongreadOfflineCheckService } from './longread-offline-check.service.js';

const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const bodySchema = z.object({ places: z.array(z.string().regex(new RegExp(`^(longread:)?${uuid}$`, 'i'))).min(1).max(200) }).strict();

@Controller('longreads')
@UseGuards(AuthGuard, RolesGuard)
export class LongreadOfflineCheckController {
  constructor(private readonly check: LongreadOfflineCheckService) {}

  @Post('offline-check')
  @HttpCode(200)
  @Roles(...rolePolicies.lessonsRead)
  async offlineCheck(@Body() body: unknown, @Req() req: AuthenticatedRequest) {
    return { unavailable: await this.check.unavailable(bodySchema.parse(body).places, req.currentUser!) };
  }
}
