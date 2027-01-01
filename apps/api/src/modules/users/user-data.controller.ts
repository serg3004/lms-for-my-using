import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Req, UseGuards } from '@nestjs/common';
import { z } from 'zod';

import { AuthGuard, RequiresConfirmation, Roles, RolesGuard, rolePolicies, type AuthenticatedRequest } from '../auth/public.js';
import { UserDataService } from './user-data.service.js';

const forgetSchema = z.object({ remove: z.boolean() }).strict();
const LONGEST_TERM_MS = 30 * 24 * 60 * 60 * 1000;
const inTerm = (value: string) => new Date(value).getTime() > Date.now() && new Date(value).getTime() <= Date.now() + LONGEST_TERM_MS;
const termSchema = z
  .object({
    until: z.string().datetime().refine(inTerm, 'The term must be in the future and no longer than 30 days').nullable(),
    ticket: z.string().trim().min(1).max(120).optional(),
  })
  .strict()
  .refine((input) => input.until === null || input.ticket !== undefined, { message: 'The request number is required', path: ['ticket'] })
  .transform((input) => (input.until === null ? { until: null, ticket: null } : { until: new Date(input.until), ticket: input.ticket! }));

/** Plan 28.17 (V9 035): the data of one person, given out or taken away. The administrator alone, after a confirmation. */
@Controller('users')
@UseGuards(AuthGuard, RolesGuard)
export class UserDataController {
  constructor(private readonly data: UserDataService) {}

  @Get(':id/data-export')
  @Roles(...rolePolicies.usersPersonalData)
  @RequiresConfirmation()
  export(@Param('id', ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest) {
    return this.data.export(request.currentUser!, id);
  }

  @Post(':id/anonymize')
  @HttpCode(200)
  @Roles(...rolePolicies.usersPersonalData)
  @RequiresConfirmation()
  forget(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.data.forget(request.currentUser!, id, forgetSchema.parse(body).remove);
  }

  @Get(':id/access-term')
  @Roles(...rolePolicies.usersPersonalData)
  accessTerm(@Param('id', ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest) {
    return this.data.accessTerm(request.currentUser!, id);
  }

  @Put(':id/access-term')
  @Roles(...rolePolicies.usersPersonalData)
  @RequiresConfirmation()
  setAccessTerm(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.data.setAccessTerm(request.currentUser!, id, termSchema.parse(body));
  }
}
