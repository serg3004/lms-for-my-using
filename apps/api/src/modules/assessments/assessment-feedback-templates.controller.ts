import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Req, UseGuards } from '@nestjs/common';
import { z } from 'zod';

import { AuthGuard, Roles, RolesGuard, rolePolicies } from '../auth/public.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import { AssessmentFeedbackService } from './assessment-feedback.service.js';
import { Undoable } from '../undo/public.js';

const copyInput = z.object({ name: z.string().trim().min(1).max(120) }).strict();

/** PR 544: the feedback forms a user saved to reuse. They belong to the organization and every test author sees them. */
@Controller('assessment-feedback-templates')
@UseGuards(AuthGuard, RolesGuard)
export class AssessmentFeedbackTemplatesController {
  constructor(private readonly feedback: AssessmentFeedbackService) {}

  @Get()
  @Roles(...rolePolicies.assessmentsCreate)
  list(@Req() request: AuthenticatedRequest) {
    return this.feedback.listTemplates(request.currentUser!.organizationId);
  }

  @Post()
  @Roles(...rolePolicies.assessmentsCreate)
  create(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.feedback.createTemplate(user.organizationId, user.id, body);
  }

  @Put(':id')
  @Roles(...rolePolicies.assessmentsCreate)
  update(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.feedback.updateTemplate(id, request.currentUser!.organizationId, body);
  }

  @Post(':id/copy')
  @Roles(...rolePolicies.assessmentsCreate)
  copy(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.feedback.copyTemplate(id, user.organizationId, user.id, copyInput.parse(body).name);
  }

  @Undoable('feedbackTemplate')
  @Delete(':id')
  @HttpCode(204)
  @Roles(...rolePolicies.assessmentsCreate)
  async remove(@Param('id', ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest) {
    await this.feedback.removeTemplate(id, request.currentUser!.organizationId);
  }
}
