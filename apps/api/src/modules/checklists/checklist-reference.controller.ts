import { ApiTags } from '@nestjs/swagger';
import { Body, Controller, Get, Param, Patch, Post, Delete, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/public.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import { Roles, rolePolicies } from '../auth/public.js';
import { RolesGuard } from '../auth/public.js';
import { ChecklistAnswerSetService } from './checklist-answer-set.service.js';
import { ChecklistScaleService } from './checklist-scale.service.js';
import { copyChecklistAnswerSetSchema, copyChecklistScaleSchema, createChecklistAnswerSetSchema, updateChecklistAnswerSetSchema, createChecklistScaleSchema, updateChecklistScaleSchema } from './checklists.schemas.js';
import { Undoable } from '../undo/public.js';

/** Evaluation scales and answer sets. */
@ApiTags('Checklists')
@Controller()
@UseGuards(AuthGuard, RolesGuard)
export class ChecklistReferenceController {
  constructor(
    private readonly scales: ChecklistScaleService,
    private readonly answerSets: ChecklistAnswerSetService,
  ) {}

  // ---- Evaluation scales (PR 293) ----
  @Get('checklist-scales')
  @Roles(...rolePolicies.checklistsRead)
  listScales(@Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.scales.list(user.organizationId, user.locale, user);
  }

  @Get('checklist-scales/:id')
  @Roles(...rolePolicies.checklistsRead)
  getScale(@Param('id') scaleId: string, @Req() request: AuthenticatedRequest) {
    return this.scales.get(scaleId, request.currentUser!.organizationId, request.currentUser!);
  }

  @Post('checklist-scales')
  @Roles(...rolePolicies.checklistsCreate)
  createScale(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input = createChecklistScaleSchema.parse(body);
    const user = request.currentUser!;
    return this.scales.create(user.organizationId, input, user.id);
  }

  @Patch('checklist-scales/:id')
  @Roles(...rolePolicies.checklistsCreate)
  updateScale(@Param('id') scaleId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input = updateChecklistScaleSchema.parse(body);
    const user = request.currentUser!;
    return this.scales.update(scaleId, user.organizationId, input, user.id);
  }

  @Post('checklist-scales/:id/copy')
  @Roles(...rolePolicies.checklistsCreate)
  copyScale(@Param('id') scaleId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input = copyChecklistScaleSchema.parse(body ?? {});
    const user = request.currentUser!;
    return this.scales.copy(scaleId, user.organizationId, input.name, user.id);
  }

  @Undoable('checklistScaleArchive') @Post('checklist-scales/:id/archive')
  @Roles(...rolePolicies.checklistsCreate)
  archiveScale(@Param('id') scaleId: string, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.scales.archive(scaleId, user.organizationId, user.id);
  }

  @Undoable('checklistScale') @Delete('checklist-scales/:id')
  @Roles(...rolePolicies.checklistsCreate)
  async deleteScale(@Param('id') scaleId: string, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    await this.scales.remove(scaleId, user.organizationId, user.id);
  }

  // ---- Answer sets for the feedback section (PR 405) ----
  @Get('checklist-answer-sets')
  @Roles(...rolePolicies.checklistsRead)
  listAnswerSets(@Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.answerSets.list(user.organizationId, user.roles.includes('admin'));
  }

  @Get('checklist-answer-sets/:id')
  @Roles(...rolePolicies.checklistsRead)
  getAnswerSet(@Param('id') answerSetId: string, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.answerSets.get(answerSetId, user.organizationId, user.roles.includes('admin'));
  }

  @Post('checklist-answer-sets')
  @Roles(...rolePolicies.checklistsCreate)
  createAnswerSet(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input = createChecklistAnswerSetSchema.parse(body);
    const user = request.currentUser!;
    return this.answerSets.create(user.organizationId, input, user.id);
  }

  @Patch('checklist-answer-sets/:id')
  @Roles(...rolePolicies.checklistsCreate)
  updateAnswerSet(@Param('id') answerSetId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input = updateChecklistAnswerSetSchema.parse(body);
    const user = request.currentUser!;
    return this.answerSets.update(answerSetId, user.organizationId, input, user.id);
  }

  @Post('checklist-answer-sets/:id/copy')
  @Roles(...rolePolicies.checklistsCreate)
  copyAnswerSet(@Param('id') answerSetId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input = copyChecklistAnswerSetSchema.parse(body ?? {});
    const user = request.currentUser!;
    return this.answerSets.copy(answerSetId, user.organizationId, input.name, user.id);
  }

  @Undoable('checklistAnswerSetArchive') @Post('checklist-answer-sets/:id/archive')
  @Roles(...rolePolicies.checklistsCreate)
  archiveAnswerSet(@Param('id') answerSetId: string, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.answerSets.archive(answerSetId, user.organizationId, user.id);
  }

  @Undoable('checklistAnswerSet') @Delete('checklist-answer-sets/:id')
  @Roles(...rolePolicies.checklistsCreate)
  async deleteAnswerSet(@Param('id') answerSetId: string, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    await this.answerSets.remove(answerSetId, user.organizationId, user.id);
  }
}
