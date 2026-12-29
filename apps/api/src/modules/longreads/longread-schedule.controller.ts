import { Body, Controller, Delete, Get, Header, Param, ParseUUIDPipe, Put, Req, UseGuards } from '@nestjs/common';
import { z } from 'zod';

import { AuthGuard, Roles, RolesGuard, rolePolicies, type AuthenticatedRequest } from '../auth/public.js';
import { ObjectAccessGuard, ObjectAccessScope } from '../object-access/public.js';
import { LongreadScheduleService } from './longread-schedule.service.js';

const scheduleInput = z.object({ publishAt: z.iso.datetime() }).strict();

/** The time at which a longread publishes itself; the same rights as publishing by hand. */
@Controller('longreads/:id/publish-schedule')
@UseGuards(AuthGuard, RolesGuard)
export class LongreadScheduleController {
  constructor(private readonly schedule: LongreadScheduleService) {}

  @Get()
  @Roles(...rolePolicies.lessonsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('longread', 'id', 'open')
  @Header('Cache-Control', 'private, no-store')
  get(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    return this.schedule.get(id, req.currentUser!);
  }

  @Put()
  @Roles(...rolePolicies.lessonsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('longread', 'id', 'edit')
  set(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AuthenticatedRequest) {
    return this.schedule.set(id, req.currentUser!, new Date(scheduleInput.parse(body).publishAt));
  }

  @Delete()
  @Roles(...rolePolicies.lessonsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('longread', 'id', 'edit')
  cancel(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    return this.schedule.cancel(id, req.currentUser!);
  }
}
