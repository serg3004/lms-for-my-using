import { Body, Controller, Get, Header, Put, Req, UseGuards } from '@nestjs/common';

import { AuthGuard, Roles, RolesGuard } from '../auth/public.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import { notificationTextSchema } from './notification-texts.schemas.js';
import { NotificationTextsService } from './notification-texts.service.js';

/** Stage 28.10: own wording of letters and notices. */
@Controller('notification-texts')
@UseGuards(AuthGuard, RolesGuard)
export class NotificationTextsController {
  constructor(private readonly texts: NotificationTextsService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  @Roles('admin')
  list(@Req() request: AuthenticatedRequest) {
    return this.texts.list(request.currentUser!.organizationId);
  }

  @Put()
  @Roles('admin')
  save(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.texts.save(request.currentUser!.organizationId, request.currentUser!.id, notificationTextSchema.parse(body));
  }
}
