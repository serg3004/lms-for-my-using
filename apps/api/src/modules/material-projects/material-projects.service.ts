import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';

export type ProjectActor = { id: string; organizationId: string; roles: string[] };
type Role = 'owner' | 'editor' | 'assigner' | 'viewer';
type RefType = 'course' | 'assessment' | 'checklist' | 'longread';

const TRASH_LIMIT = 200;
const RECENT_LIMIT = 30;

function person(user: { firstName: string; lastName: string; email: string }): string {
  return [user.lastName, user.firstName].filter(Boolean).join(' ') || user.email;
}

/**
 * Stage 27.14: projects of «Учебные материалы». A project is empty when made and filled by people with their own records
 * (folders, links, and records that point at a course, test, checklist or longread of the library). Roles: owner (everything),
 * editor (records), assigner and viewer (read); «для всей организации» may open the project for reading.
 */
@Injectable()
export class MaterialProjectsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService = new AuditLogService(prisma),
  ) {}

  // ---- who may do what ----

  private async load(actor: ProjectActor, projectId: string) {
    const project = await this.prisma.materialProject.findFirst({
      where: { id: projectId, organizationId: actor.organizationId, deletedAt: null },
      include: { members: { include: { user: { select: { id: true, firstName: true, lastName: true, email: true } } }, orderBy: { createdAt: 'asc' } } },
    });
    if (!project) throw new NotFoundException('Project not found');
    const mine = project.members.find((member) => member.userId === actor.id)?.role as Role | undefined;
    // An administrator who is not a member still sees (and cleans up) every project of the organization.
    const role: Role | null = mine ?? (project.orgAccess === 'view' ? 'viewer' : actor.roles.includes('admin') ? 'viewer' : null);
    if (!role) throw new NotFoundException('Project not found');
    return { project, role };
  }

  private needOwner(role: Role) {
    if (role !== 'owner') throw new ForbiddenException('Only the owner of the project can do this');
  }

  private needEditor(role: Role) {
    if (role !== 'owner' && role !== 'editor') throw new ForbiddenException('Only an owner or an editor can change the records');
  }

  // ---- projects ----

  async list(actor: ProjectActor) {
    const projects = await this.prisma.materialProject.findMany({
      where: { organizationId: actor.organizationId, deletedAt: null, OR: [{ members: { some: { userId: actor.id } } }, { orgAccess: 'view' }] },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      include: { members: { select: { userId: true, role: true, user: { select: { firstName: true, lastName: true, email: true } } } } },
    });
    return projects.map((project) => ({
      id: project.id, name: project.name, orgAccess: project.orgAccess,
      role: (project.members.find((member) => member.userId === actor.id)?.role ?? 'viewer') as Role,
      members: project.members.slice(0, 4).map((member) => ({ id: member.userId, name: person(member.user) })),
      memberCount: project.members.length,
    }));
  }

  async create(actor: ProjectActor, input: { name: string }) {
    const project = await this.prisma.materialProject.create({
      data: { organizationId: actor.organizationId, name: input.name, createdById: actor.id, members: { create: { userId: actor.id, role: 'owner' } } },
    });
    await this.auditLog.record({ organizationId: actor.organizationId, actorId: actor.id, action: 'material_project.created', targetType: 'material_project', targetId: project.id, summary: `Made the project "${project.name}"` });
    return { id: project.id, name: project.name };
  }

  async get(actor: ProjectActor, projectId: string) {
    const { project, role } = await this.load(actor, projectId);
    return {
      id: project.id, name: project.name, orgAccess: project.orgAccess, role,
      members: project.members.map((member) => ({ userId: member.userId, name: person(member.user), email: member.user.email, role: member.role as Role })),
    };
  }

  async update(actor: ProjectActor, projectId: string, input: { name?: string; orgAccess?: 'none' | 'view' }) {
    const { role } = await this.load(actor, projectId);
    this.needOwner(role);
    const updated = await this.prisma.materialProject.update({ where: { id: projectId }, data: { ...(input.name ? { name: input.name } : {}), ...(input.orgAccess ? { orgAccess: input.orgAccess } : {}) } });
    await this.auditLog.record({ organizationId: actor.organizationId, actorId: actor.id, action: 'material_project.updated', targetType: 'material_project', targetId: projectId, summary: `Changed the project "${updated.name}"`, metadata: { orgAccess: updated.orgAccess } });
    return { id: updated.id, name: updated.name, orgAccess: updated.orgAccess };
  }

  async remove(actor: ProjectActor, projectId: string) {
    const { project, role } = await this.load(actor, projectId);
    this.needOwner(role);
    await this.prisma.materialProject.update({ where: { id: projectId }, data: { deletedAt: new Date() } });
    await this.auditLog.record({ organizationId: actor.organizationId, actorId: actor.id, action: 'material_project.deleted', targetType: 'material_project', targetId: projectId, summary: `Deleted the project "${project.name}"` });
    return { id: projectId, deleted: true };
  }

  // ---- members ----

  async candidates(actor: ProjectActor, search?: string) {
    const users = await this.prisma.user.findMany({
      where: {
        organizationId: actor.organizationId, deletedAt: null, status: { in: ['active', 'invited'] },
        ...(search ? { OR: [{ firstName: { contains: search, mode: 'insensitive' } }, { lastName: { contains: search, mode: 'insensitive' } }, { email: { contains: search, mode: 'insensitive' } }] } : {}),
      },
      orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }, { id: 'asc' }], take: 30,
      select: { id: true, firstName: true, lastName: true, email: true },
    });
    return users.map((user) => ({ id: user.id, name: person(user), email: user.email }));
  }

  async addMember(actor: ProjectActor, projectId: string, input: { userId: string; role: 'editor' | 'assigner' | 'viewer' }) {
    const { project, role } = await this.load(actor, projectId);
    this.needOwner(role);
    const user = await this.prisma.user.findFirst({ where: { id: input.userId, organizationId: actor.organizationId, deletedAt: null }, select: { id: true } });
    if (!user) throw new BadRequestException('The person is not in this organization');
    if (project.members.some((member) => member.userId === input.userId)) throw new BadRequestException('The person is already in the project');
    await this.prisma.materialProjectMember.create({ data: { projectId, userId: input.userId, role: input.role } });
    await this.auditLog.record({ organizationId: actor.organizationId, actorId: actor.id, action: 'material_project.member_changed', targetType: 'material_project', targetId: projectId, summary: `Added a member to the project "${project.name}"`, metadata: { userId: input.userId, role: input.role } });
    return this.get(actor, projectId);
  }

  async setMemberRole(actor: ProjectActor, projectId: string, userId: string, roleName: 'editor' | 'assigner' | 'viewer') {
    const { project, role } = await this.load(actor, projectId);
    this.needOwner(role);
    const member = project.members.find((entry) => entry.userId === userId);
    if (!member) throw new NotFoundException('Member not found');
    if (member.role === 'owner') throw new BadRequestException('The role of the owner cannot be changed');
    await this.prisma.materialProjectMember.update({ where: { id: member.id }, data: { role: roleName } });
    await this.auditLog.record({ organizationId: actor.organizationId, actorId: actor.id, action: 'material_project.member_changed', targetType: 'material_project', targetId: projectId, summary: `Changed a role in the project "${project.name}"`, metadata: { userId, role: roleName } });
    return this.get(actor, projectId);
  }

  async removeMember(actor: ProjectActor, projectId: string, userId: string) {
    const { project, role } = await this.load(actor, projectId);
    this.needOwner(role);
    const member = project.members.find((entry) => entry.userId === userId);
    if (!member) throw new NotFoundException('Member not found');
    if (member.role === 'owner') throw new BadRequestException('The owner cannot be removed');
    await this.prisma.materialProjectMember.delete({ where: { id: member.id } });
    await this.auditLog.record({ organizationId: actor.organizationId, actorId: actor.id, action: 'material_project.member_changed', targetType: 'material_project', targetId: projectId, summary: `Removed a member from the project "${project.name}"`, metadata: { userId } });
    return this.get(actor, projectId);
  }

  // ---- records ----

  private async refTitles(organizationId: string, items: Array<{ refType: string | null; refId: string | null }>) {
    const ids = (type: RefType) => [...new Set(items.filter((item) => item.refType === type && item.refId).map((item) => item.refId!))];
    const where = (list: string[]) => ({ id: { in: list }, organizationId });
    const [courses, assessments, checklists, longreads] = await Promise.all([
      ids('course').length ? this.prisma.course.findMany({ where: { ...where(ids('course')), deletedAt: null }, select: { id: true, title: true } }) : [],
      ids('assessment').length ? this.prisma.assessment.findMany({ where: { ...where(ids('assessment')), deletedAt: null }, select: { id: true, title: true } }) : [],
      ids('checklist').length ? this.prisma.checklist.findMany({ where: { ...where(ids('checklist')), deletedAt: null }, select: { id: true, title: true } }) : [],
      ids('longread').length ? this.prisma.longread.findMany({ where: { ...where(ids('longread')), deletedAt: null }, select: { id: true, title: true } }) : [],
    ]);
    const titles = new Map<string, string>();
    for (const [type, rows] of [['course', courses], ['assessment', assessments], ['checklist', checklists], ['longread', longreads]] as const) {
      for (const row of rows) titles.set(`${type}:${row.id}`, row.title);
    }
    return titles;
  }

  private async shape(actor: ProjectActor, rows: Array<{ id: string; projectId: string; parentId: string | null; kind: string; title: string; refType: string | null; refId: string | null; url: string | null; updatedAt: Date; deletedAt: Date | null }>, extra: Map<string, { projectName: string }> = new Map()) {
    const titles = await this.refTitles(actor.organizationId, rows);
    const favorites = rows.length ? await this.prisma.materialProjectFavorite.findMany({ where: { userId: actor.id, itemId: { in: rows.map((row) => row.id) } }, select: { itemId: true } }) : [];
    const starred = new Set(favorites.map((row) => row.itemId));
    return rows.map((row) => ({
      id: row.id, projectId: row.projectId, projectName: extra.get(row.projectId)?.projectName ?? null, parentId: row.parentId, kind: row.kind,
      // The record shows the current title of the object it points at, so a renamed course is renamed here too.
      title: row.refType && row.refId ? (titles.get(`${row.refType}:${row.refId}`) ?? row.title) : row.title,
      refType: row.refType, refId: row.refId, missing: Boolean(row.refType && row.refId && !titles.has(`${row.refType}:${row.refId}`)),
      url: row.url, updatedAt: row.updatedAt, deletedAt: row.deletedAt, favorite: starred.has(row.id),
    }));
  }

  async items(actor: ProjectActor, projectId: string, query: { parentId?: string; search?: string }) {
    await this.load(actor, projectId);
    // The search looks through the whole project (by the current title of linked objects too); without it a level is shown.
    const needle = query.search?.toLocaleLowerCase();
    const rows = await this.prisma.materialProjectItem.findMany({
      where: { projectId, deletedAt: null, ...(needle ? {} : { parentId: query.parentId ?? null }) },
      orderBy: [{ kind: 'asc' }, { title: 'asc' }, { id: 'asc' }], take: needle ? 2000 : 500,
    });
    const shaped = await this.shape(actor, rows);
    const items = needle ? shaped.filter((item) => item.title.toLocaleLowerCase().includes(needle)).slice(0, 500) : shaped;
    // Folders first, then the rest by name.
    items.sort((a, b) => Number(b.kind === 'folder') - Number(a.kind === 'folder') || a.title.localeCompare(b.title, 'ru'));
    let path: Array<{ id: string; title: string }> = [];
    if (query.parentId && !query.search) {
      let cursor: string | null = query.parentId;
      while (cursor && path.length < 20) {
        const folder: { id: string; title: string; parentId: string | null } | null = await this.prisma.materialProjectItem.findFirst({ where: { id: cursor, projectId, deletedAt: null, kind: 'folder' }, select: { id: true, title: true, parentId: true } });
        if (!folder) throw new NotFoundException('Folder not found');
        path = [{ id: folder.id, title: folder.title }, ...path];
        cursor = folder.parentId;
      }
    }
    return { items, path };
  }

  private async checkRef(organizationId: string, refType: RefType, refId: string): Promise<string> {
    const where = { id: refId, organizationId, deletedAt: null };
    const found = refType === 'course' ? await this.prisma.course.findFirst({ where, select: { title: true } })
      : refType === 'assessment' ? await this.prisma.assessment.findFirst({ where, select: { title: true } })
        : refType === 'checklist' ? await this.prisma.checklist.findFirst({ where, select: { title: true } })
          : await this.prisma.longread.findFirst({ where, select: { title: true } });
    if (!found) throw new BadRequestException('The object is not found in the library');
    return found.title;
  }

  async createItem(actor: ProjectActor, projectId: string, input: { kind: string; title: string; parentId?: string | null; refType?: RefType; refId?: string; url?: string }) {
    const { role } = await this.load(actor, projectId);
    this.needEditor(role);
    if (input.parentId) {
      const parent = await this.prisma.materialProjectItem.findFirst({ where: { id: input.parentId, projectId, deletedAt: null, kind: 'folder' }, select: { id: true } });
      if (!parent) throw new BadRequestException('The folder is not found');
    }
    const linked = input.refType && input.refId ? await this.checkRef(actor.organizationId, input.refType, input.refId) : null;
    const created = await this.prisma.materialProjectItem.create({
      data: { projectId, parentId: input.parentId ?? null, kind: input.kind, title: linked ?? input.title, refType: input.refType ?? null, refId: input.refId ?? null, url: input.url ?? null, createdById: actor.id },
    });
    return (await this.shape(actor, [created]))[0]!;
  }

  private async loadItem(actor: ProjectActor, projectId: string, itemId: string, deleted = false) {
    const item = await this.prisma.materialProjectItem.findFirst({ where: { id: itemId, projectId, deletedAt: deleted ? { not: null } : null } });
    if (!item) throw new NotFoundException('Record not found');
    return item;
  }

  private async descendants(projectId: string, rootId: string): Promise<string[]> {
    const found: string[] = [];
    let level = [rootId];
    while (level.length && found.length < 5000) {
      const children = await this.prisma.materialProjectItem.findMany({ where: { projectId, parentId: { in: level } }, select: { id: true } });
      level = children.map((child) => child.id);
      found.push(...level);
    }
    return found;
  }

  async updateItem(actor: ProjectActor, projectId: string, itemId: string, input: { title?: string; parentId?: string | null }) {
    const { role } = await this.load(actor, projectId);
    this.needEditor(role);
    const item = await this.loadItem(actor, projectId, itemId);
    const data: Prisma.MaterialProjectItemUncheckedUpdateInput = {};
    if (input.title) data.title = input.title;
    if (input.parentId !== undefined) {
      if (input.parentId) {
        const parent = await this.prisma.materialProjectItem.findFirst({ where: { id: input.parentId, projectId, deletedAt: null, kind: 'folder' }, select: { id: true } });
        if (!parent) throw new BadRequestException('The folder is not found');
        if (input.parentId === itemId || (await this.descendants(projectId, itemId)).includes(input.parentId)) throw new BadRequestException('A folder cannot be moved into itself');
      }
      data.parentId = input.parentId;
    }
    const updated = await this.prisma.materialProjectItem.update({ where: { id: item.id }, data });
    return (await this.shape(actor, [updated]))[0]!;
  }

  /** A record goes to the trash with everything inside it, all at the same moment, so that it comes back whole. */
  async deleteItem(actor: ProjectActor, projectId: string, itemId: string) {
    const { project, role } = await this.load(actor, projectId);
    this.needEditor(role);
    const item = await this.loadItem(actor, projectId, itemId);
    const ids = [item.id, ...(await this.descendants(projectId, item.id))];
    const at = new Date();
    await this.prisma.materialProjectItem.updateMany({ where: { id: { in: ids }, deletedAt: null }, data: { deletedAt: at, deletedById: actor.id } });
    await this.auditLog.record({ organizationId: actor.organizationId, actorId: actor.id, action: 'material_project.item_deleted', targetType: 'material_project', targetId: projectId, summary: `Moved a record of the project "${project.name}" to the trash`, metadata: { itemId, kind: item.kind } });
    return { id: item.id, deleted: true };
  }

  async restoreItem(actor: ProjectActor, projectId: string, itemId: string) {
    const { role } = await this.load(actor, projectId);
    this.needEditor(role);
    const item = await this.loadItem(actor, projectId, itemId, true);
    const parentAlive = item.parentId ? await this.prisma.materialProjectItem.findFirst({ where: { id: item.parentId, deletedAt: null }, select: { id: true } }) : null;
    const ids = [item.id, ...(await this.descendants(projectId, item.id))];
    // What went to the trash together with this record comes back with it; older deletions inside stay in the trash.
    await this.prisma.materialProjectItem.updateMany({ where: { id: { in: ids }, deletedAt: item.deletedAt }, data: { deletedAt: null, deletedById: null } });
    if (item.parentId && !parentAlive) await this.prisma.materialProjectItem.update({ where: { id: item.id }, data: { parentId: null } });
    const restored = await this.prisma.materialProjectItem.findUniqueOrThrow({ where: { id: item.id } });
    return (await this.shape(actor, [restored]))[0]!;
  }

  // ---- favorites and the lists of the left panel ----

  async setFavorite(actor: ProjectActor, projectId: string, itemId: string, on: boolean) {
    await this.load(actor, projectId);
    const item = await this.loadItem(actor, projectId, itemId);
    if (on) await this.prisma.materialProjectFavorite.upsert({ where: { userId_itemId: { userId: actor.id, itemId: item.id } }, create: { userId: actor.id, itemId: item.id }, update: {} });
    else await this.prisma.materialProjectFavorite.deleteMany({ where: { userId: actor.id, itemId: item.id } });
    return { id: item.id, favorite: on };
  }

  private async visibleProjects(actor: ProjectActor, writableOnly = false) {
    const projects = await this.prisma.materialProject.findMany({
      where: { organizationId: actor.organizationId, deletedAt: null, ...(writableOnly ? { members: { some: { userId: actor.id, role: { in: ['owner', 'editor'] } } } } : { OR: [{ members: { some: { userId: actor.id } } }, { orgAccess: 'view' }] }) },
      select: { id: true, name: true },
    });
    return new Map(projects.map((project) => [project.id, { projectName: project.name }]));
  }

  async recent(actor: ProjectActor) {
    const visible = await this.visibleProjects(actor);
    if (visible.size === 0) return [];
    const rows = await this.prisma.materialProjectItem.findMany({ where: { projectId: { in: [...visible.keys()] }, deletedAt: null, kind: { not: 'folder' } }, orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }], take: RECENT_LIMIT });
    return this.shape(actor, rows, visible);
  }

  async favorites(actor: ProjectActor) {
    const visible = await this.visibleProjects(actor);
    if (visible.size === 0) return [];
    const rows = await this.prisma.materialProjectItem.findMany({ where: { projectId: { in: [...visible.keys()] }, deletedAt: null, favorites: { some: { userId: actor.id } } }, orderBy: [{ title: 'asc' }, { id: 'asc' }], take: 200 });
    return this.shape(actor, rows, visible);
  }

  /** The trash shows only what the person may bring back: records of projects where they are an owner or an editor. Only the top of each deleted branch is listed. */
  async trash(actor: ProjectActor) {
    const writable = await this.visibleProjects(actor, true);
    if (writable.size === 0) return [];
    const all = await this.prisma.materialProjectItem.findMany({ where: { projectId: { in: [...writable.keys()] }, deletedAt: { not: null } }, select: { id: true, parentId: true, deletedAt: true }, take: 5000 });
    // A child that went to the trash together with its folder is not listed on its own.
    const together = new Set(all.filter((child) => child.parentId && all.some((parent) => parent.id === child.parentId && parent.deletedAt?.getTime() === child.deletedAt?.getTime())).map((child) => child.id));
    const tops = (await this.prisma.materialProjectItem.findMany({ where: { id: { in: all.filter((row) => !together.has(row.id)).map((row) => row.id) } }, orderBy: [{ deletedAt: 'desc' }, { id: 'asc' }], take: TRASH_LIMIT }));
    return this.shape(actor, tops, writable);
  }
}
