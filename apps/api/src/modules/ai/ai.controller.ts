import { aiAnimationInputSchema, aiDraftInputSchema } from '@lms/shared/ai';
import { Body, Controller, Get, HttpCode, Post, Put, Req, UseGuards } from '@nestjs/common';

import { AuthGuard, Roles, RolesGuard, rolePolicies } from '../auth/public.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import { AiService } from './ai.service.js';

/** PR 560: the AI layer. Authors ask whether anything is available and for drafts; only an administrator sees or changes the settings. */
@Controller('ai')
@UseGuards(AuthGuard, RolesGuard)
export class AiController {
  constructor(private readonly ai: AiService) {}

  @Get('status')
  @Roles(...rolePolicies.lessonsCreate)
  status(@Req() req: AuthenticatedRequest) {
    return this.ai.status(req.currentUser!.organizationId);
  }

  @Get('settings')
  @Roles(...rolePolicies.organizationFeaturesWrite)
  settings(@Req() req: AuthenticatedRequest) {
    return this.ai.settings(req.currentUser!.organizationId);
  }

  @Put('settings')
  @Roles(...rolePolicies.organizationFeaturesWrite)
  saveSettings(@Body() body: unknown, @Req() req: AuthenticatedRequest) {
    return this.ai.saveSettings(req.currentUser!, body);
  }

  @Get('usage')
  @Roles(...rolePolicies.organizationFeaturesWrite)
  usage(@Req() req: AuthenticatedRequest) {
    return this.ai.usage(req.currentUser!.organizationId);
  }

  /** Stage 27.20: the helper window and the trial chat. Who may ask is decided by the organization (profile roles). */
  @Post('ask')
  @HttpCode(200)
  @Roles(...rolePolicies.aiAsk)
  ask(@Body() body: unknown, @Req() req: AuthenticatedRequest) {
    return this.ai.ask(req.currentUser!, body);
  }

  @Post('draft')
  @HttpCode(200)
  @Roles(...rolePolicies.lessonsCreate)
  draft(@Body() body: unknown, @Req() req: AuthenticatedRequest) {
    if (body && typeof body === 'object' && 'feature' in body && body.feature === 'image_animation') {
      return this.ai.animate(req.currentUser!, aiAnimationInputSchema.parse(body));
    }
    return this.ai.draft(req.currentUser!, aiDraftInputSchema.parse(body));
  }
}
