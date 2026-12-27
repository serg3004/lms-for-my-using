import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Put, Query, Req, UseGuards } from '@nestjs/common';

import { AuthGuard, Roles, RolesGuard, rolePolicies } from '../auth/public.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import { MaterialProjectsService, type ProjectActor } from './material-projects.service.js';
import { addMemberSchema, candidatesQuerySchema, createItemSchema, createProjectSchema, itemsQuerySchema, updateItemSchema, updateMemberSchema, updateProjectSchema } from './material-projects.schemas.js';
import { Undoable } from '../undo/public.js';

const actorOf = (request: AuthenticatedRequest): ProjectActor => {
  const user = request.currentUser!;
  return { id: user.id, organizationId: user.organizationId, roles: user.roles };
};

/** Stage 27.14: projects of «Учебные материалы». The role inside a project decides what a person may do there (see the service). */
@Controller('material-projects')
@UseGuards(AuthGuard, RolesGuard)
export class MaterialProjectsController {
  constructor(private readonly projects: MaterialProjectsService) {}

  @Get()
  @Roles(...rolePolicies.materialProjectsRead)
  list(@Req() request: AuthenticatedRequest) {
    return this.projects.list(actorOf(request)).then((items) => ({ items }));
  }

  @Post()
  @Roles(...rolePolicies.coursesCreate)
  create(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.projects.create(actorOf(request), createProjectSchema.parse(body));
  }

  @Get('recent')
  @Roles(...rolePolicies.materialProjectsRead)
  recent(@Req() request: AuthenticatedRequest) {
    return this.projects.recent(actorOf(request)).then((items) => ({ items }));
  }

  @Get('favorites')
  @Roles(...rolePolicies.materialProjectsRead)
  favorites(@Req() request: AuthenticatedRequest) {
    return this.projects.favorites(actorOf(request)).then((items) => ({ items }));
  }

  @Get('trash')
  @Roles(...rolePolicies.coursesCreate)
  trash(@Req() request: AuthenticatedRequest) {
    return this.projects.trash(actorOf(request)).then((items) => ({ items }));
  }

  @Get('candidates')
  @Roles(...rolePolicies.coursesCreate)
  candidates(@Query() query: unknown, @Req() request: AuthenticatedRequest) {
    return this.projects.candidates(actorOf(request), candidatesQuerySchema.parse(query).search).then((items) => ({ items }));
  }

  @Get(':id')
  @Roles(...rolePolicies.materialProjectsRead)
  get(@Param('id', ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest) {
    return this.projects.get(actorOf(request), id);
  }

  @Patch(':id')
  @Roles(...rolePolicies.coursesCreate)
  update(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.projects.update(actorOf(request), id, updateProjectSchema.parse(body));
  }

  @Undoable('materialProject')
  @Delete(':id')
  @Roles(...rolePolicies.coursesCreate)
  remove(@Param('id', ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest) {
    return this.projects.remove(actorOf(request), id);
  }

  @Post(':id/members')
  @Roles(...rolePolicies.coursesCreate)
  addMember(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.projects.addMember(actorOf(request), id, addMemberSchema.parse(body));
  }

  @Patch(':id/members/:userId')
  @Roles(...rolePolicies.coursesCreate)
  setMemberRole(@Param('id', ParseUUIDPipe) id: string, @Param('userId', ParseUUIDPipe) userId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.projects.setMemberRole(actorOf(request), id, userId, updateMemberSchema.parse(body).role);
  }

  @Undoable('materialProjectMember')
  @Delete(':id/members/:userId')
  @Roles(...rolePolicies.coursesCreate)
  removeMember(@Param('id', ParseUUIDPipe) id: string, @Param('userId', ParseUUIDPipe) userId: string, @Req() request: AuthenticatedRequest) {
    return this.projects.removeMember(actorOf(request), id, userId);
  }

  @Get(':id/items')
  @Roles(...rolePolicies.materialProjectsRead)
  items(@Param('id', ParseUUIDPipe) id: string, @Query() query: unknown, @Req() request: AuthenticatedRequest) {
    return this.projects.items(actorOf(request), id, itemsQuerySchema.parse(query));
  }

  @Post(':id/items')
  @Roles(...rolePolicies.coursesCreate)
  createItem(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.projects.createItem(actorOf(request), id, createItemSchema.parse(body));
  }

  @Patch(':id/items/:itemId')
  @Roles(...rolePolicies.coursesCreate)
  updateItem(@Param('id', ParseUUIDPipe) id: string, @Param('itemId', ParseUUIDPipe) itemId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.projects.updateItem(actorOf(request), id, itemId, updateItemSchema.parse(body));
  }

  @Undoable('materialProjectItem')
  @Delete(':id/items/:itemId')
  @Roles(...rolePolicies.coursesCreate)
  deleteItem(@Param('id', ParseUUIDPipe) id: string, @Param('itemId', ParseUUIDPipe) itemId: string, @Req() request: AuthenticatedRequest) {
    return this.projects.deleteItem(actorOf(request), id, itemId);
  }

  @Post(':id/items/:itemId/restore')
  @Roles(...rolePolicies.coursesCreate)
  restoreItem(@Param('id', ParseUUIDPipe) id: string, @Param('itemId', ParseUUIDPipe) itemId: string, @Req() request: AuthenticatedRequest) {
    return this.projects.restoreItem(actorOf(request), id, itemId);
  }

  @Put(':id/items/:itemId/favorite')
  @Roles(...rolePolicies.coursesCreate)
  addFavorite(@Param('id', ParseUUIDPipe) id: string, @Param('itemId', ParseUUIDPipe) itemId: string, @Req() request: AuthenticatedRequest) {
    return this.projects.setFavorite(actorOf(request), id, itemId, true);
  }

  @Delete(':id/items/:itemId/favorite')
  @Roles(...rolePolicies.coursesCreate)
  removeFavorite(@Param('id', ParseUUIDPipe) id: string, @Param('itemId', ParseUUIDPipe) itemId: string, @Req() request: AuthenticatedRequest) {
    return this.projects.setFavorite(actorOf(request), id, itemId, false);
  }
}
