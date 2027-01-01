import { Body, Controller, Get, Param, Patch, Post, Put, Req, UseGuards } from '@nestjs/common';

import { AuthGuard, Roles, RolesGuard, rolePolicies, RequiresConfirmation } from '../auth/public.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import { RoleRightsService } from './role-rights.service.js';
import { createRightsRoleSchema, editRightsRoleSchema, updateRoleRightsSchema } from './role-rights.schemas.js';

/** Stage 28.9: the matrix of rights and the role cards. Administrator only, as every role change. */
@Controller('role-rights')
@UseGuards(AuthGuard, RolesGuard)
export class RoleRightsController {
  constructor(private readonly rights: RoleRightsService) {}

  @Get()
  @Roles(...rolePolicies.customRolesManage)
  matrix(@Req() request: AuthenticatedRequest) {
    return this.rights.matrix(request.currentUser!.organizationId);
  }

  @RequiresConfirmation()
  @Put()
  @Roles(...rolePolicies.customRolesManage)
  update(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    const user = request.currentUser!;
    return this.rights.update(user.organizationId, updateRoleRightsSchema.parse(body), user.id);
  }

  @RequiresConfirmation()
  @Post('roles')
  @Roles(...rolePolicies.customRolesManage)
  createRole(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    const user = request.currentUser!;
    return this.rights.createRole(user.organizationId, createRightsRoleSchema.parse(body), user.id);
  }

  @RequiresConfirmation()
  @Patch('roles/:id')
  @Roles(...rolePolicies.customRolesManage)
  editRole(@Req() request: AuthenticatedRequest, @Param('id') roleId: string, @Body() body: unknown) {
    const user = request.currentUser!;
    return this.rights.editRole(user.organizationId, roleId, editRightsRoleSchema.parse(body), user.id);
  }

  @Get('users/:userId')
  @Roles(...rolePolicies.customRolesManage)
  userRights(@Req() request: AuthenticatedRequest, @Param('userId') userId: string) {
    return this.rights.userRights(request.currentUser!.organizationId, userId);
  }
}
