import { Body, Controller, Get, Header, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Req, UseGuards } from '@nestjs/common';

import { AuthGuard, Roles, RolesGuard, rolePolicies, type AuthenticatedRequest } from '../auth/public.js';
import { feedbackChapterQuery, feedbackInput, feedbackListQuery, interactionBatch, replyInput } from './longread-interactions.schemas.js';
import { LongreadInteractionsService } from './longread-interactions.service.js';

const idPipe = new ParseUUIDPipe({ optional: true });
const target = (id: string | undefined, lessonId: string | undefined) => lessonId ? { lessonId } : { longreadId: id! };

@Controller()
@UseGuards(AuthGuard, RolesGuard)
export class LongreadInteractionsController {
  constructor(private readonly interactions: LongreadInteractionsService) {}

  @Post(['longreads/:id/interactions', 'lessons/:lessonId/longread/interactions'])
  @Roles(...rolePolicies.lessonsRead)
  @HttpCode(204)
  record(@Param('id', idPipe) id: string | undefined, @Param('lessonId', idPipe) lessonId: string | undefined, @Req() req: AuthenticatedRequest, @Body() body: unknown) {
    return this.interactions.record(target(id, lessonId), req.currentUser!, interactionBatch.parse(body));
  }

  @Get(['longreads/:id/chapter-feedback', 'lessons/:lessonId/longread/chapter-feedback'])
  @Roles(...rolePolicies.lessonsRead)
  @Header('Cache-Control', 'private, no-store')
  mine(@Param('id', idPipe) id: string | undefined, @Param('lessonId', idPipe) lessonId: string | undefined, @Req() req: AuthenticatedRequest, @Query() query: unknown) {
    return this.interactions.mine(target(id, lessonId), req.currentUser!, feedbackChapterQuery.parse(query));
  }

  @Put(['longreads/:id/chapter-feedback', 'lessons/:lessonId/longread/chapter-feedback'])
  @Roles(...rolePolicies.lessonsRead)
  save(@Param('id', idPipe) id: string | undefined, @Param('lessonId', idPipe) lessonId: string | undefined, @Req() req: AuthenticatedRequest, @Body() body: unknown) {
    return this.interactions.saveFeedback(target(id, lessonId), req.currentUser!, feedbackInput.parse(body));
  }

  @Get('longreads/:id/analytics/feedback')
  @Roles(...rolePolicies.lessonsCreate)
  @Header('Cache-Control', 'private, no-store')
  list(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest, @Query() query: unknown) {
    return this.interactions.feedback(id, req.currentUser!, feedbackListQuery.parse(query));
  }

  @Put('longreads/:id/analytics/feedback/:feedbackId/reply')
  @Roles(...rolePolicies.lessonsCreate)
  @HttpCode(204)
  reply(@Param('id', ParseUUIDPipe) id: string, @Param('feedbackId', ParseUUIDPipe) feedbackId: string, @Req() req: AuthenticatedRequest, @Body() body: unknown) {
    return this.interactions.reply(id, feedbackId, req.currentUser!, replyInput.parse(body).reply);
  }
}
