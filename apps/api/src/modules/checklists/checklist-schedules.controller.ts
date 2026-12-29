import { Body, Controller, Delete, Get, HttpCode, Param, Put, Req, UseGuards } from '@nestjs/common';

import { AuthGuard, OrganizationScopeGuard, rolePolicies, Roles, RolesGuard, type AuthenticatedRequest } from '../auth/public.js';
import { ObjectAccessGuard, ObjectAccessScope } from '../object-access/public.js';
import { saveChecklistScheduleSchema } from './checklist-schedule.schemas.js';
import { ChecklistSchedulesService } from './checklist-schedules.service.js';

/** Plan 28.11 (7): the repeat of one checklist. Whoever may assign it may make it assign itself. */
@Controller('checklists/:checklistId/schedule')
@UseGuards(AuthGuard, RolesGuard, OrganizationScopeGuard, ObjectAccessGuard)
export class ChecklistSchedulesController {
  constructor(private readonly schedules: ChecklistSchedulesService) {}

  @Get()
  @Roles(...rolePolicies.checklistInstancesCreate)
  @ObjectAccessScope('checklist', 'checklistId', 'open')
  get(@Param('checklistId') checklistId: string, @Req() request: AuthenticatedRequest) {
    return this.schedules.get(request.currentUser!.organizationId, checklistId);
  }

  @Put()
  @Roles(...rolePolicies.checklistInstancesCreate)
  @ObjectAccessScope('checklist', 'checklistId', 'open')
  save(@Param('checklistId') checklistId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.schedules.save(user.organizationId, checklistId, saveChecklistScheduleSchema.parse(body), user);
  }

  @Delete()
  @HttpCode(204)
  @Roles(...rolePolicies.checklistInstancesCreate)
  @ObjectAccessScope('checklist', 'checklistId', 'open')
  remove(@Param('checklistId') checklistId: string, @Req() request: AuthenticatedRequest) {
    return this.schedules.remove(request.currentUser!.organizationId, checklistId);
  }
}
