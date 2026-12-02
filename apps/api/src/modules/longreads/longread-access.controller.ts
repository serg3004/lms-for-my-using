import { Body, Controller, Get, Header, Param, ParseUUIDPipe, Patch, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { z } from 'zod';

import { AuthGuard, Roles, RolesGuard, rolePolicies, type AuthenticatedRequest } from '../auth/public.js';
import { createLongreadRule, longreadCatalogSettings, toggleLongreadRule } from './longread-access.schemas.js';
import { LongreadAccessService } from './longread-access.service.js';

const pageSchema = z.coerce.number().int().min(1).max(100_000).default(1);

@Controller('longreads')
@UseGuards(AuthGuard, RolesGuard)
export class LongreadAccessController {
  constructor(private readonly access: LongreadAccessService) {}

  @Get('standalone/catalog')
  @Header('Cache-Control', 'private, no-store')
  @Roles(...rolePolicies.lessonsRead)
  catalog(@Req() req: AuthenticatedRequest) {
    return this.access.catalog(req.currentUser!);
  }

  @Post(':id/catalog/enroll')
  @Roles(...rolePolicies.lessonsRead)
  enroll(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    return this.access.enroll(id, req.currentUser!);
  }

  @Get(':id/access-settings')
  @Header('Cache-Control', 'private, no-store')
  @Roles(...rolePolicies.longreadRulesManage)
  settings(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    return this.access.settings(id, req.currentUser!);
  }

  @Post(':id/assignment-rules')
  @Roles(...rolePolicies.longreadRulesManage)
  createRule(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AuthenticatedRequest) {
    return this.access.createRule(id, req.currentUser!, createLongreadRule.parse(body));
  }

  @Patch(':id/assignment-rules/:ruleId')
  @Roles(...rolePolicies.longreadRulesManage)
  setRuleEnabled(@Param('id', ParseUUIDPipe) id: string, @Param('ruleId', ParseUUIDPipe) ruleId: string, @Body() body: unknown, @Req() req: AuthenticatedRequest) {
    return this.access.setRuleEnabled(id, ruleId, req.currentUser!, toggleLongreadRule.parse(body).enabled);
  }

  @Get(':id/assignment-rules/:ruleId/history')
  @Header('Cache-Control', 'private, no-store')
  @Roles(...rolePolicies.longreadRulesManage)
  history(@Param('id', ParseUUIDPipe) id: string, @Param('ruleId', ParseUUIDPipe) ruleId: string, @Query('page') page: unknown, @Req() req: AuthenticatedRequest) {
    return this.access.history(id, ruleId, req.currentUser!, pageSchema.parse(page));
  }

  @Put(':id/catalog')
  @Roles(...rolePolicies.longreadCatalogManage)
  updateCatalog(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AuthenticatedRequest) {
    return this.access.updateCatalog(id, req.currentUser!, longreadCatalogSettings.parse(body));
  }
}
