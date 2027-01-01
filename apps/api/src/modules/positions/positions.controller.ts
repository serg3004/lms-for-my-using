import { Body, Controller, Get, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBody, ApiCreatedResponse, ApiOkResponse, ApiQuery } from '@nestjs/swagger';

import {
  AuthGuard,
  OrganizationScope,
  OrganizationScopeGuard,
  Roles,
  rolePolicies,
  RolesGuard,
} from '../auth/public.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import { PositionsService } from './positions.service.js';
import { openApiSchema } from '../../openapi/zod-schema.js';
import {
  createPositionSchema,
  listPositionsQuerySchema,
  positionPageResponseSchema,
  positionResponseSchema,
  positionStatusSchema,
  updatePositionSchema,
} from './positions.schemas.js';

// The contract of these routes (apps/api/openapi/contract.json); the web client is typed from it.
const position = openApiSchema(positionResponseSchema, 'output');
const positionPage = openApiSchema(positionPageResponseSchema, 'output');

@Controller('positions')
@UseGuards(AuthGuard, RolesGuard)
export class PositionsController {
  constructor(private readonly positionsService: PositionsService) {}

  @Get()
  @Roles(...rolePolicies.positionsRead)
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'pageSize', required: false, type: Number })
  @ApiQuery({ name: 'search', required: false, type: String })
  @ApiQuery({ name: 'status', required: false, enum: positionStatusSchema.options })
  @ApiOkResponse({ schema: positionPage })
  listPositions(@Query() query: unknown, @Req() request: AuthenticatedRequest) {
    const parsed = listPositionsQuerySchema.parse(query);
    return this.positionsService.listPositions(request.currentUser!.organizationId, parsed);
  }

  @Post()
  @UseGuards(AuthGuard, RolesGuard, OrganizationScopeGuard)
  @Roles(...rolePolicies.positionsWrite)
  @OrganizationScope('body', 'organizationId')
  @ApiBody({ schema: openApiSchema(createPositionSchema, 'input') })
  @ApiCreatedResponse({ schema: position })
  createPosition(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input = createPositionSchema.parse(body);
    return this.positionsService.createPosition(input, request.currentUser?.id ?? null);
  }

  @Get(':id')
  @Roles(...rolePolicies.positionsRead)
  @ApiOkResponse({ schema: position })
  getPosition(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.positionsService.getPosition(id, request.currentUser!.organizationId);
  }

  @Patch(':id')
  @Roles(...rolePolicies.positionsWrite)
  @ApiBody({ schema: openApiSchema(updatePositionSchema, 'input') })
  @ApiOkResponse({ schema: position })
  updatePosition(@Param('id') id: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input = updatePositionSchema.parse(body);
    return this.positionsService.updatePosition(id, request.currentUser!.organizationId, input, request.currentUser!.id);
  }

  @Post(':id/archive')
  @Roles(...rolePolicies.positionsWrite)
  @ApiCreatedResponse({ schema: position })
  archivePosition(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.positionsService.archivePosition(id, request.currentUser!.organizationId, request.currentUser!.id);
  }

  @Post(':id/restore')
  @Roles(...rolePolicies.positionsWrite)
  @ApiCreatedResponse({ schema: position })
  restorePosition(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.positionsService.restorePosition(id, request.currentUser!.organizationId, request.currentUser!.id);
  }
}
