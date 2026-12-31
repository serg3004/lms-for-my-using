import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Req, UseGuards, Delete } from '@nestjs/common';

import { AuthGuard, Roles, RolesGuard, rolePolicies, RequiresConfirmation } from '../auth/public.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import { addSpaceAdminSchema, createSpaceSchema, updateSpaceSchema } from './accounts.schemas.js';
import { AccountsService } from './accounts.service.js';
import { Undoable } from '../undo/public.js';

/** Stage 27.21: spaces of an account. Everyone with the administrator role sees their space; only the account owner changes them. */
@Controller('account/spaces')
@UseGuards(AuthGuard, RolesGuard)
export class AccountsController {
  constructor(private readonly accounts: AccountsService) {}

  @Get()
  @Roles(...rolePolicies.accountSpacesRead)
  list(@Req() request: AuthenticatedRequest) {
    return this.accounts.list(request.currentUser!);
  }

  @Post()
  @Roles(...rolePolicies.accountSpacesManage)
  create(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.accounts.create(request.currentUser!, createSpaceSchema.parse(body));
  }

  @Patch(':id')
  @Roles(...rolePolicies.accountSpacesManage)
  update(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.accounts.update(request.currentUser!, id, updateSpaceSchema.parse(body));
  }

  @RequiresConfirmation()
  @Post(':id/admins')
  @Roles(...rolePolicies.accountSpacesManage)
  addAdmin(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.accounts.addAdmin(request.currentUser!, id, addSpaceAdminSchema.parse(body));
  }

  @Undoable('spaceAdmin')
  @RequiresConfirmation()
  @Delete(':id/admins/:userId')
  @HttpCode(200)
  @Roles(...rolePolicies.accountSpacesManage)
  removeAdmin(@Param('id', ParseUUIDPipe) id: string, @Param('userId', ParseUUIDPipe) userId: string, @Req() request: AuthenticatedRequest) {
    return this.accounts.removeAdmin(request.currentUser!, id, userId);
  }

  @Post(':id/archive')
  @HttpCode(200)
  @Roles(...rolePolicies.accountSpacesManage)
  archive(@Param('id', ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest) {
    return this.accounts.archive(request.currentUser!, id);
  }

  @Post(':id/restore')
  @HttpCode(200)
  @Roles(...rolePolicies.accountSpacesManage)
  restore(@Param('id', ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest) {
    return this.accounts.restore(request.currentUser!, id);
  }
}
