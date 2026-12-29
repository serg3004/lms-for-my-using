import { Body, Controller, Delete, Get, Header, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import { z } from 'zod';

import { AuthGuard, Roles, RolesGuard, rolePolicies, type AuthenticatedRequest } from '../auth/public.js';
import { ObjectAccessGuard, ObjectAccessScope } from '../object-access/public.js';
import { LongreadSavedBlocksService } from './longread-saved-blocks.service.js';

const saveInput = z.object({ blockId: z.uuid(), name: z.string().trim().min(1).max(120) }).strict();

/** Own blocks of the authors: the list is common, keeping and inserting go through the longread being edited. */
@Controller()
@UseGuards(AuthGuard, RolesGuard)
export class LongreadSavedBlocksController {
  constructor(private readonly saved: LongreadSavedBlocksService) {}

  @Get('longread-saved-blocks')
  @Roles(...rolePolicies.lessonsCreate)
  @Header('Cache-Control', 'private, no-store')
  list(@Req() req: AuthenticatedRequest) {
    return this.saved.list(req.currentUser!);
  }

  @Delete('longread-saved-blocks/:savedId')
  @Roles(...rolePolicies.lessonsCreate)
  remove(@Param('savedId', ParseUUIDPipe) savedId: string, @Req() req: AuthenticatedRequest) {
    return this.saved.delete(req.currentUser!, savedId);
  }

  @Post('longreads/:id/saved-blocks')
  @Roles(...rolePolicies.lessonsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('longread', 'id', 'edit')
  save(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AuthenticatedRequest) {
    return this.saved.save(req.currentUser!, id, saveInput.parse(body));
  }

  @Post('longreads/:id/saved-blocks/:savedId')
  @Roles(...rolePolicies.lessonsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('longread', 'id', 'edit')
  use(@Param('id', ParseUUIDPipe) id: string, @Param('savedId', ParseUUIDPipe) savedId: string, @Req() req: AuthenticatedRequest) {
    return this.saved.use(req.currentUser!, id, savedId);
  }
}
