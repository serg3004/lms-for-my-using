import { Body, Controller, Get, HttpCode, Post, Req, UseGuards } from '@nestjs/common';
import { z } from 'zod';

import { AuthGuard, type AuthenticatedRequest } from './auth.guard.js';
import { ConfirmationService } from './confirmation.service.js';
import { AuthenticatedAccess } from './roles.js';

const confirmationSchema = z.object({ password: z.string().min(1).max(255), code: z.string().trim().min(1).max(20).optional() }).strict();

@Controller('auth/confirm')
@UseGuards(AuthGuard)
export class ConfirmationController {
  constructor(private readonly confirmation: ConfirmationService) {}

  @Get()
  @AuthenticatedAccess()
  state(@Req() request: AuthenticatedRequest) {
    return this.confirmation.state(request.currentUser!, request.headers);
  }

  @Post()
  @HttpCode(204)
  @AuthenticatedAccess()
  async confirm(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input = confirmationSchema.parse(body);
    await this.confirmation.confirm(request.currentUser!, request.headers, input.password, input.code);
  }
}
