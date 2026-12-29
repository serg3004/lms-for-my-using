import { Body, Controller, Delete, Get, Header, Param, ParseUUIDPipe, Post, Put, Req, UseGuards } from '@nestjs/common';
import { z } from 'zod';

import { AuthGuard, Roles, RolesGuard, rolePolicies, type AuthenticatedRequest } from '../auth/public.js';
import { ObjectAccessGuard, ObjectAccessScope } from '../object-access/public.js';
import { LongreadCommentsService } from './longread-comments.service.js';

const commentInput = z.object({ blockId: z.uuid(), text: z.string().trim().min(1).max(2000) }).strict();
const resolveInput = z.object({ resolved: z.boolean() }).strict();

/** The discussion of a draft, for the people who may open it in the editor. */
@Controller('longreads/:id/comments')
@UseGuards(AuthGuard, RolesGuard)
export class LongreadCommentsController {
  constructor(private readonly comments: LongreadCommentsService) {}

  @Get()
  @Roles(...rolePolicies.lessonsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('longread', 'id', 'open')
  @Header('Cache-Control', 'private, no-store')
  list(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    return this.comments.list(id, req.currentUser!);
  }

  @Post()
  @Roles(...rolePolicies.lessonsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('longread', 'id', 'open')
  add(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AuthenticatedRequest) {
    const { blockId, text } = commentInput.parse(body);
    return this.comments.add(id, req.currentUser!, blockId, text);
  }

  @Put(':commentId')
  @Roles(...rolePolicies.lessonsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('longread', 'id', 'open')
  resolve(@Param('id', ParseUUIDPipe) id: string, @Param('commentId', ParseUUIDPipe) commentId: string, @Body() body: unknown, @Req() req: AuthenticatedRequest) {
    return this.comments.resolve(id, req.currentUser!, commentId, resolveInput.parse(body).resolved);
  }

  @Delete(':commentId')
  @Roles(...rolePolicies.lessonsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('longread', 'id', 'open')
  remove(@Param('id', ParseUUIDPipe) id: string, @Param('commentId', ParseUUIDPipe) commentId: string, @Req() req: AuthenticatedRequest) {
    return this.comments.remove(id, req.currentUser!, commentId);
  }
}
