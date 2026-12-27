import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put, Query, Req, UseGuards } from '@nestjs/common';

import { AuthGuard, Roles, RolesGuard, rolePolicies } from '../auth/public.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import { createEscalationRuleSchema, escalationLogQuerySchema, preferencesSchema, updateEscalationRuleSchema } from './escalation.schemas.js';
import { EscalationService } from './escalation.service.js';
import { Undoable } from '../undo/public.js';

/** Stage 27.17: the choice of channels of the signed-in person, and for the administrator the escalation rules, their log and a run on demand. */
@Controller()
@UseGuards(AuthGuard, RolesGuard)
export class EscalationController {
  constructor(private readonly escalation: EscalationService) {}

  @Get('notification-preferences')
  @Roles(...rolePolicies.notificationsRead)
  getPreferences(@Req() request: AuthenticatedRequest) {
    return this.escalation.getPreferences(request.currentUser!.id, request.currentUser!.organizationId);
  }

  @Put('notification-preferences')
  @Roles(...rolePolicies.notificationsWrite)
  setPreferences(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.escalation.setPreferences(request.currentUser!.id, request.currentUser!.organizationId, preferencesSchema.parse(body).matrix);
  }

  @Get('escalation/rules')
  @Roles(...rolePolicies.escalationManage)
  async listRules(@Req() request: AuthenticatedRequest) {
    return { items: await this.escalation.listRules(request.currentUser!.organizationId) };
  }

  @Post('escalation/rules')
  @Roles(...rolePolicies.escalationManage)
  createRule(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.escalation.createRule(request.currentUser!.organizationId, request.currentUser!.id, createEscalationRuleSchema.parse(body));
  }

  @Patch('escalation/rules/:id')
  @Roles(...rolePolicies.escalationManage)
  updateRule(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.escalation.updateRule(request.currentUser!.organizationId, id, updateEscalationRuleSchema.parse(body), request.currentUser!.id);
  }

  @Undoable('escalationRule')
  @Delete('escalation/rules/:id')
  @HttpCode(204)
  @Roles(...rolePolicies.escalationManage)
  async deleteRule(@Param('id', ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest) {
    await this.escalation.deleteRule(request.currentUser!.organizationId, id, request.currentUser!.id);
  }

  @Get('escalation/log')
  @Roles(...rolePolicies.escalationManage)
  async log(@Query() query: unknown, @Req() request: AuthenticatedRequest) {
    return { items: await this.escalation.listLog(request.currentUser!.organizationId, escalationLogQuerySchema.parse(query).limit) };
  }

  @Post('escalation/run')
  @HttpCode(200)
  @Roles(...rolePolicies.escalationManage)
  run(@Req() request: AuthenticatedRequest) {
    return this.escalation.run(request.currentUser!.organizationId);
  }
}
