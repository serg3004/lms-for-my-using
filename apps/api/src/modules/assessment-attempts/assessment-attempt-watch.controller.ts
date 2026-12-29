import { z } from 'zod';
import { Body, Controller, HttpCode, Param, Post, Req, UseGuards } from '@nestjs/common';

import { AuthGuard, Roles, RolesGuard, rolePolicies, type AuthenticatedRequest } from '../auth/public.js';
import { AssessmentAttemptWatchService } from './assessment-attempt-watch.service.js';

const leaveSchema = z.object({ awaySeconds: z.number().int().min(0).max(86_400) }).strict();

/** Stage 28.11: both calls work on the caller's own running attempt only. */
@Controller('attempts/:id')
@UseGuards(AuthGuard, RolesGuard)
export class AssessmentAttemptWatchController {
  constructor(private readonly watch: AssessmentAttemptWatchService) {}

  @Post('question')
  @HttpCode(200)
  @Roles(...rolePolicies.assessmentAttemptsCreate)
  openQuestion(@Param('id') attemptId: string, @Req() request: AuthenticatedRequest) {
    return this.watch.openQuestion(z.guid().parse(attemptId), request.currentUser!.id, request.currentUser!.organizationId);
  }

  @Post('page-leave')
  @HttpCode(200)
  @Roles(...rolePolicies.assessmentAttemptsCreate)
  pageLeft(@Param('id') attemptId: string, @Req() request: AuthenticatedRequest, @Body() body: unknown) {
    return this.watch.pageLeft(z.guid().parse(attemptId), request.currentUser!.id, request.currentUser!.organizationId, leaveSchema.parse(body).awaySeconds);
  }
}
