import { Body, Controller, Delete, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';

import { AuthGuard, Roles, rolePolicies, RolesGuard } from '../auth/public.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import { assignmentRuleBodySchema, assignmentRuleUpdateSchema } from './assignment-rules.schemas.js';
import { AssignmentRulesService } from './assignment-rules.service.js';
import { Undoable } from '../undo/public.js';

/** Stage 27.9: rules that assign courses by themselves. Only an administrator reads and changes them. */
@Controller('assignment-rules')
@UseGuards(AuthGuard, RolesGuard)
export class AssignmentRulesController {
  constructor(private readonly rules: AssignmentRulesService) {}

  @Get()
  @Roles(...rolePolicies.organizationsRead)
  list(@Req() request: AuthenticatedRequest) {
    return this.rules.list(request.currentUser!.organizationId);
  }

  @Post('preview')
  @Roles(...rolePolicies.organizationsRead)
  preview(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.rules.preview(request.currentUser!.organizationId, body);
  }

  @Post('run')
  @Roles(...rolePolicies.organizationFeaturesWrite)
  run(@Req() request: AuthenticatedRequest) {
    return this.rules.runAll(request.currentUser!.organizationId, request.currentUser!.id);
  }

  @Post()
  @Roles(...rolePolicies.organizationFeaturesWrite)
  create(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.rules.create(request.currentUser!.organizationId, request.currentUser!.id, assignmentRuleBodySchema.parse(body));
  }

  @Patch(':id')
  @Roles(...rolePolicies.organizationFeaturesWrite)
  update(@Param('id') id: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.rules.update(request.currentUser!.organizationId, id, assignmentRuleUpdateSchema.parse(body), request.currentUser!.id);
  }

  @Undoable('assignmentRule')
  @Delete(':id')
  @Roles(...rolePolicies.organizationFeaturesWrite)
  remove(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.rules.remove(request.currentUser!.organizationId, id, request.currentUser!.id);
  }
}
