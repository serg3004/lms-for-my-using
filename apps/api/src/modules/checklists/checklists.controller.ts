import { ApiTags } from '@nestjs/swagger';
import { presentLearnerInstance } from './checklist-learner-result.js';
import { Body, Controller, ForbiddenException, Get, Param, Patch, Post, Delete, Query, Req, UseGuards, UseInterceptors } from '@nestjs/common';
import { AuthGuard } from '../auth/public.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import { isLearnerOnly, OrganizationScope, OrganizationScopeGuard, Roles, rolePolicies } from '../auth/public.js';
import { RolesGuard } from '../auth/public.js';
import { ChecklistWorkplaceSettingsService } from './checklist-workplace-settings.service.js';
import { listTemplates } from './checklist-templates.js';
import { startChecklistSchema } from './checklist-start.schemas.js';
import { ChecklistsService } from './checklists.service.js';
import { ObjectAccessGuard, ObjectAccessList, ObjectAccessListInterceptor, ObjectAccessScope } from '../object-access/public.js';
import { bulkChecklistActionSchema, checklistListQuerySchema, checklistTemplatesQuerySchema, createChecklistFromTemplateSchema, createChecklistFromOrgTemplateSchema, createChecklistOrgTemplateSchema, updateChecklistOrgTemplateSchema, updateChecklistPublicAccessSchema, createChecklistSchema, updateChecklistSchema, updateChecklistWorkplaceSettingsSchema } from './checklists.schemas.js';
import { assertUuid } from './checklist-http.js';
import { Undoable } from '../undo/public.js';

/** Sheets themselves: the list, templates, settings, copies and workplace settings. */
@ApiTags('Checklists')
@Controller()
@UseGuards(AuthGuard, RolesGuard)
export class ChecklistsController {
  constructor(
    private readonly checklistsService: ChecklistsService,
    private readonly workplaceSettings: ChecklistWorkplaceSettingsService,
  ) {}

  // ---- Workplace-training settings (docs/architecture/adr/ADR_CHECKLIST_SESSION_OVERLAY.md) ----
  @Get('checklists/workplace-settings')
  @Roles(...rolePolicies.checklistWorkplaceSettingsRead)
  getWorkplaceSettings(@Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    // PR 365: roster names belong to the access settings, so only their editors get them (the admin).
    return this.workplaceSettings.getSettings(user.organizationId, rolePolicies.checklistAccessSettingsWrite.some((role) => user.roles.includes(role)));
  }

  @Patch('checklists/workplace-settings')
  @Roles(...rolePolicies.checklistWorkplaceSettingsWrite)
  async updateWorkplaceSettings(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input = updateChecklistWorkplaceSettingsSchema.parse(body);
    const user = request.currentUser!;
    // PR 365: the other three roles change every other setting but not who may be an observer.
    if (!rolePolicies.checklistAccessSettingsWrite.some((role) => user.roles.includes(role)) && await this.workplaceSettings.changesAccessSettings(user.organizationId, input)) {
      throw new ForbiddenException('Only an administrator can change who may be an observer');
    }
    return this.workplaceSettings.updateSettings(user.organizationId, input, user.id);
  }

  // ---- Templates ----
  @Get('checklists')
  @Roles(...rolePolicies.checklistsRead)
  @UseInterceptors(ObjectAccessListInterceptor)
  @ObjectAccessList('checklist')
  listChecklists(@Query() rawQuery: unknown, @Req() request: AuthenticatedRequest) {
    const { status, search } = checklistListQuerySchema.parse(rawQuery);
    return this.checklistsService.listChecklists(request.currentUser!.organizationId, status, request.currentUser!, search);
  }

  /** PR 511: what the organization allows, for the builder: a checklist cannot switch on what is off here. */
  @Get('checklists/input-policy')
  @Roles(...rolePolicies.checklistsRead)
  getInputPolicy(@Req() request: AuthenticatedRequest) {
    return this.checklistsService.getInputPolicy(request.currentUser!.organizationId);
  }

  /** PR 464: public (link/QR) entry settings of a free sheet. Read: every sheet role (the token only for an administrator). */
  @Get('checklists/:id/public-access')
  @Roles(...rolePolicies.checklistsRead)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('checklist', 'id', 'open')
  async getPublicAccess(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    assertUuid(id);
    const user = request.currentUser!;
    return this.checklistsService.getPublicAccess(user.organizationId, id, user);
  }

  @Patch('checklists/:id/public-access')
  @Roles(...rolePolicies.checklistAccessSettingsWrite)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('checklist', 'id', 'edit')
  async updatePublicAccess(@Param('id') id: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    assertUuid(id);
    const user = request.currentUser!;
    return this.checklistsService.updatePublicAccess(user.organizationId, id, user, updateChecklistPublicAccessSchema.parse(body));
  }

  /** PR 464: a new token; the old link stops working at once. */
  @Post('checklists/:id/public-access/reissue')
  @Roles(...rolePolicies.checklistAccessSettingsWrite)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('checklist', 'id', 'edit')
  async reissuePublicAccess(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    assertUuid(id);
    const user = request.currentUser!;
    return this.checklistsService.reissuePublicAccess(user.organizationId, id, user);
  }

  @Get('checklist-templates')
  @Roles(...rolePolicies.checklistsCreate)
  listChecklistTemplates(@Query() rawQuery: unknown) {
    return { items: listTemplates(checklistTemplatesQuerySchema.parse(rawQuery).locale) };
  }

  @Post('checklists/from-template')
  @Roles(...rolePolicies.checklistsCreate)
  createChecklistFromTemplate(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input = createChecklistFromTemplateSchema.parse(body);
    return this.checklistsService.createFromTemplate(input.templateKey, input.locale, request.currentUser!.organizationId, request.currentUser!.id, input.folderId);
  }

  // PR 367: organization templates. Everyone who builds sheets reads and starts from them; only an administrator changes them.
  @Get('checklist-org-templates')
  @Roles(...rolePolicies.checklistsCreate)
  listOrgTemplates(@Req() request: AuthenticatedRequest) {
    return this.checklistsService.listOrgTemplates(request.currentUser!.organizationId).then((items) => ({ items }));
  }

  @Post('checklist-org-templates')
  @Roles(...rolePolicies.checklistTemplatesManage)
  async createOrgTemplate(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.checklistsService.createOrgTemplate(user.organizationId, createChecklistOrgTemplateSchema.parse(body), user.id);
  }

  @Patch('checklist-org-templates/:id')
  @Roles(...rolePolicies.checklistTemplatesManage)
  async updateOrgTemplate(@Param('id') templateId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.checklistsService.updateOrgTemplate(templateId, user.organizationId, updateChecklistOrgTemplateSchema.parse(body), user.id);
  }

  @Undoable('checklistTemplate') @Delete('checklist-org-templates/:id')
  @Roles(...rolePolicies.checklistTemplatesManage)
  async deleteOrgTemplate(@Param('id') templateId: string, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    await this.checklistsService.deleteOrgTemplate(templateId, user.organizationId, user.id);
    return { id: templateId };
  }

  @Post('checklists/from-org-template')
  @Roles(...rolePolicies.checklistsCreate)
  async createChecklistFromOrgTemplate(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    const input = createChecklistFromOrgTemplateSchema.parse(body);
    return this.checklistsService.createFromOrgTemplate(input.templateId, user.organizationId, user.id, input.folderId);
  }

  // PR 353: catalog and self-start of free-access checklists. Declared before `checklists/:id` so
  // `free` is not parsed as a checklist id. The subject of a start is always the caller.
  @Get('checklists/free')
  @Roles(...rolePolicies.checklistsStartFree)
  listFreeChecklists(@Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    return this.checklistsService.listFreeChecklists(user.organizationId, user.id);
  }

  @Post('checklists/:id/start')
  @Roles(...rolePolicies.checklistsStartFree)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('checklist', 'id', 'edit')
  async startFreeChecklist(@Param('id') checklistId: string, @Req() request: AuthenticatedRequest, @Body() body?: unknown) {
    const user = request.currentUser!;
    return presentLearnerInstance(await this.checklistsService.startFreeChecklist(checklistId, user.organizationId, user.id, startChecklistSchema.parse(body ?? {}).workplaceToken), !isLearnerOnly(user.roles));
  }

  @Get('checklists/:id')
  @Roles(...rolePolicies.checklistsRead)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('checklist', 'id', 'open')
  getChecklist(@Param('id') checklistId: string, @Req() request: AuthenticatedRequest) {
    return this.checklistsService.getChecklist(checklistId, request.currentUser!.organizationId);
  }

  @Post('checklists')
  @UseGuards(AuthGuard, RolesGuard, OrganizationScopeGuard)
  @Roles(...rolePolicies.checklistsCreate)
  @OrganizationScope('body', 'organizationId')
  async createChecklist(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input = createChecklistSchema.parse(body);
    this.assertMayUseFreeAccess(input.accessMode, request.currentUser!);
    return this.checklistsService.createChecklist(input, request.currentUser!.id);
  }

  @Patch('checklists/:id')
  @Roles(...rolePolicies.checklistsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('checklist', 'id', 'edit')
  async updateChecklist(@Param('id') checklistId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    await this.checklistsService.assertCanEdit({ checklistId }, request.currentUser!.organizationId, request.currentUser!);
    const input = updateChecklistSchema.parse(body);
    if (input.accessMode !== undefined) await this.assertMayChangeAccessMode(checklistId, input.accessMode, request.currentUser!);
    if (input.folderId !== undefined) await this.checklistsService.assertCanPlaceInFolder(input.folderId, request.currentUser!.organizationId, request.currentUser!);
    if (input.moduleSettings?.observers !== undefined
      && !rolePolicies.checklistAccessSettingsWrite.some((role) => request.currentUser!.roles.includes(role))
      && await this.checklistsService.changesSheetObservers(checklistId, request.currentUser!.organizationId, input.moduleSettings.observers)) {
      throw new ForbiddenException('Only an administrator can change who may observe a checklist');
    }
    if (input.allowEditByAll !== undefined) await this.checklistsService.assertCanChangeEditAccess(checklistId, request.currentUser!.organizationId, request.currentUser!);
    return this.checklistsService.updateChecklist(checklistId, request.currentUser!.organizationId, input, request.currentUser!.id);
  }

  // PR 394: declared before any `checklists/:id` route that could swallow "bulk" as an id.
  @Post('checklists/bulk')
  @Roles(...rolePolicies.checklistsCreate)
  async bulkChecklistAction(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input = bulkChecklistActionSchema.parse(body);
    if (input.action === 'move') await this.checklistsService.assertCanPlaceInFolder(input.folderId ?? null, request.currentUser!.organizationId, request.currentUser!);
    return this.checklistsService.bulkAction(input.action, input.ids, request.currentUser!.organizationId, request.currentUser!, input.folderId ?? null);
  }

  @Post('checklists/:id/copy')
  @Roles(...rolePolicies.checklistsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('checklist', 'id', 'edit')
  copyChecklist(@Param('id') checklistId: string, @Req() request: AuthenticatedRequest) {
    return this.checklistsService.copyChecklist(checklistId, request.currentUser!.organizationId, request.currentUser!.id, this.mayUseFreeAccess(request.currentUser!));
  }

  @Undoable('checklist') @Delete('checklists/:id')
  @Roles(...rolePolicies.checklistsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('checklist', 'id', 'edit')
  async deleteChecklist(@Param('id') checklistId: string, @Req() request: AuthenticatedRequest) {
    await this.checklistsService.assertCanEdit({ checklistId }, request.currentUser!.organizationId, request.currentUser!);
    return this.checklistsService.deleteChecklist(checklistId, request.currentUser!.organizationId, request.currentUser!.id);
  }

  /**
   * PR 298: closes PR 286's unfinished "server-side enforcement" of `feedbackVisibility` for the
   * one read path that actually needs it -- the employee's own session list/detail. Only the
   * caller's own learner-ness and the tenant's policy matter here, never a per-session override.
   */
  private mayUseFreeAccess(user: NonNullable<AuthenticatedRequest['currentUser']>) {
    return rolePolicies.checklistFreeAccessCreate.some((role) => user.roles.includes(role));
  }

  /** PR 366: other roles with `checklistsCreate` only create "assigned" checklists. */
  private assertMayUseFreeAccess(accessMode: 'assigned' | 'free', user: NonNullable<AuthenticatedRequest['currentUser']>) {
    if (accessMode === 'free' && !this.mayUseFreeAccess(user)) {
      throw new ForbiddenException('Only an administrator can create a free-access checklist');
    }
  }

  /** Switching the mode in either direction is administrator-only; resending the stored value is not a change. */
  private async assertMayChangeAccessMode(checklistId: string, accessMode: 'assigned' | 'free', user: NonNullable<AuthenticatedRequest['currentUser']>) {
    if (this.mayUseFreeAccess(user)) return;
    const current = await this.checklistsService.getChecklist(checklistId, user.organizationId);
    if (current.accessMode !== accessMode) throw new ForbiddenException('Only an administrator can change the free-access mode of a checklist');
  }
}
