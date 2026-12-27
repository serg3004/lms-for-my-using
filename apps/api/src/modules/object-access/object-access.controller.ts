import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Put, Query, Req, UseGuards } from '@nestjs/common';

import { AuthGuard, Roles, RolesGuard, rolePolicies } from '../auth/public.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import { candidatesQuerySchema, commentsQuerySchema, coversQuerySchema, coverTypeSchema, createCommentSchema, historyQuerySchema, objectTypeSchema, setCoverSchema, setObjectAccessSchema } from './object-access.schemas.js';
import { ObjectAccessService, type AccessActor } from './object-access.service.js';
import { Undoable } from '../undo/public.js';

const actorOf = (request: AuthenticatedRequest): AccessActor => {
  const user = request.currentUser!;
  return { id: user.id, organizationId: user.organizationId, roles: user.roles };
};

/** Stage 27.15: the three windows «Доступ к объекту», «Обсуждение» and «История изменений». */
@Controller()
@UseGuards(AuthGuard, RolesGuard)
export class ObjectAccessController {
  constructor(private readonly access: ObjectAccessService) {}

  @Get('object-access/candidates')
  @Roles(...rolePolicies.coursesCreate)
  candidates(@Query() query: unknown, @Req() request: AuthenticatedRequest) {
    return this.access.candidates(actorOf(request), candidatesQuerySchema.parse(query).search).then((items) => ({ items }));
  }

  @Get('object-access/:type/:id')
  @Roles(...rolePolicies.coursesCreate)
  get(@Param('type') type: string, @Param('id', ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest) {
    return this.access.get(actorOf(request), objectTypeSchema.parse(type), id);
  }

  @Put('object-access/:type/:id')
  @Roles(...rolePolicies.coursesCreate)
  set(@Param('type') type: string, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.access.set(actorOf(request), objectTypeSchema.parse(type), id, setObjectAccessSchema.parse(body));
  }

  @Get('object-comments')
  @Roles(...rolePolicies.courseAnalyticsRead)
  listComments(@Query() query: unknown, @Req() request: AuthenticatedRequest) {
    const { targetType, targetId } = commentsQuerySchema.parse(query);
    return this.access.listComments(actorOf(request), targetType, targetId).then((items) => ({ items }));
  }

  @Post('object-comments')
  @Roles(...rolePolicies.courseAnalyticsRead)
  addComment(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const { targetType, targetId, body: text } = createCommentSchema.parse(body);
    return this.access.addComment(actorOf(request), targetType, targetId, text);
  }

  @Undoable('objectComment')
  @Delete('object-comments/:id')
  @Roles(...rolePolicies.courseAnalyticsRead)
  async deleteComment(@Param('id', ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest) {
    await this.access.deleteComment(actorOf(request), id);
    return { ok: true };
  }

  @Get('object-history/:type/:id')
  @Roles(...rolePolicies.courseAnalyticsRead)
  history(@Param('type') type: string, @Param('id', ParseUUIDPipe) id: string, @Query() query: unknown, @Req() request: AuthenticatedRequest) {
    const { page, pageSize } = historyQuerySchema.parse(query);
    return this.access.history(actorOf(request), objectTypeSchema.parse(type), id, page, pageSize);
  }

  @Get('object-covers')
  @Roles(...rolePolicies.coursesCreate, ...rolePolicies.assessmentAttemptsRead)
  listCovers(@Query() query: unknown, @Req() request: AuthenticatedRequest) {
    return this.access.listCovers(actorOf(request), coversQuerySchema.parse(query).type);
  }

  @Put('object-covers/:type/:id')
  @Roles(...rolePolicies.coursesCreate)
  setCover(@Param('type') type: string, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.access.setCover(actorOf(request), coverTypeSchema.parse(type), id, setCoverSchema.parse(body));
  }
}
