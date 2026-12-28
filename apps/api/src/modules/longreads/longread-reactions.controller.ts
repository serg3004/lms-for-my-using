import { Body, Controller, Get, Header, Param, ParseUUIDPipe, Put, Req, UseGuards } from '@nestjs/common';
import { z } from 'zod';

import { AuthGuard, Roles, RolesGuard, rolePolicies, type AuthenticatedRequest } from '../auth/public.js';
import { LongreadReactionsService } from './longread-reactions.service.js';

const idPipe = new ParseUUIDPipe({ optional: true });
const target = (id: string | undefined, lessonId: string | undefined) => lessonId ? { lessonId } : { longreadId: id! };
const reactionInput = z.object({ emoji: z.string().min(1).max(16).nullable() }).strict();

@Controller()
@UseGuards(AuthGuard, RolesGuard)
export class LongreadReactionsController {
  constructor(private readonly reactions: LongreadReactionsService) {}

  @Get(['longreads/:id/reactions', 'lessons/:lessonId/longread/reactions'])
  @Roles(...rolePolicies.lessonsRead)
  @Header('Cache-Control', 'private, no-store')
  list(@Param('id', idPipe) id: string | undefined, @Param('lessonId', idPipe) lessonId: string | undefined, @Req() req: AuthenticatedRequest) {
    return this.reactions.list(target(id, lessonId), req.currentUser!);
  }

  @Put(['longreads/:id/reactions/:blockId', 'lessons/:lessonId/longread/reactions/:blockId'])
  @Roles(...rolePolicies.lessonsRead)
  react(@Param('id', idPipe) id: string | undefined, @Param('lessonId', idPipe) lessonId: string | undefined, @Param('blockId', ParseUUIDPipe) blockId: string, @Req() req: AuthenticatedRequest, @Body() body: unknown) {
    return this.reactions.react(target(id, lessonId), req.currentUser!, blockId, reactionInput.parse(body).emoji);
  }
}
