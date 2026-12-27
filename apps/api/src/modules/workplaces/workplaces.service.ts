import { randomBytes } from 'node:crypto';

import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { z } from 'zod';

import { currentTime } from '../../common/clock.js';
import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { ChecklistSheetAnalytics } from '../checklists/public.js';
import { isManagerTeamScoped, type TeamScopeActor } from '../manager-team-scope/public.js';
import { OrganizationAccessScopeService } from '../organization-access-scope/public.js';
import { distanceMeters, geoState } from './geo-distance.js';
import type { createWorkplaceSchema, geoRulesSchema, updateWorkplaceSchema, WorkplaceKind } from './workplaces.schemas.js';

const DAY_MS = 86_400_000;
const MAX_WORKPLACES = 500;
const MAP_LIMIT = 3000;
const DEFAULT_RADIUS = 150;
const DEFAULT_LOW_THRESHOLD = 70;

const personName = (user: { firstName: string; lastName: string; email: string } | undefined) => (user ? [user.lastName, user.firstName].filter(Boolean).join(' ') || user.email : '—');

type Row = { id: string; name: string; departmentId: string | null; kind: string; targetId: string; token: string; latitude: number | null; longitude: number | null; mapOnly: boolean; createdAt: Date; updatedAt: Date };

/** One point per session: the start capture wins over the end one. */
function onePerSession<Capture extends { sessionId: string; capturePoint: string }>(captures: Capture[]): Capture[] {
  const bySession = new Map<string, Capture>();
  for (const capture of captures) {
    const kept = bySession.get(capture.sessionId);
    if (!kept || (capture.capturePoint === 'start' && kept.capturePoint !== 'start')) bySession.set(capture.sessionId, capture);
  }
  return [...bySession.values()];
}

/** Stage 28.7: self-filled checks have no session; their place is recorded at the finish. Shaped like the places of sessions. */
async function selfFilledPlaces(prisma: PrismaService, organizationId: string, since: Date, visible: Prisma.ChecklistInstanceWhereInput) {
  const rows = await prisma.checklistInstanceLocation.findMany({
    where: { organizationId, status: 'captured', latitude: { not: null }, longitude: { not: null }, capturedAt: { gte: since }, instance: { deletedAt: null, session: { is: null }, ...visible } },
    orderBy: [{ capturedAt: 'desc' }, { id: 'asc' }],
    take: MAP_LIMIT,
    select: {
      id: true, latitude: true, longitude: true, accuracyMeters: true, capturedAt: true,
      instance: { select: { userId: true, checklistId: true, percentage: true, scored: true, checklist: { select: { title: true } } } },
    },
  });
  return rows.map((row) => ({ ...row, sessionId: null as string | null, capturePoint: 'end' as const, observerId: row.instance.userId }));
}

/** Stage 27.18: workplaces with QR codes, the map of the places checks were made at, and the rules of the allowed distance. */
@Injectable()
export class WorkplacesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
    private readonly orgAccessScope: OrganizationAccessScopeService = new OrganizationAccessScopeService(prisma),
  ) {}

  /** What a workplace opens, by kind: the title of the checklist, course, material or longread, or null when it no longer exists. */
  private async titles(organizationId: string, rows: Pick<Row, 'kind' | 'targetId'>[]): Promise<Map<string, string>> {
    const ids = (kind: WorkplaceKind) => [...new Set(rows.filter((row) => row.kind === kind).map((row) => row.targetId))];
    const [checklists, courses, materials, longreads] = await Promise.all([
      this.prisma.checklist.findMany({ where: { organizationId, deletedAt: null, id: { in: ids('checklist') } }, select: { id: true, title: true } }),
      this.prisma.course.findMany({ where: { organizationId, deletedAt: null, id: { in: ids('course') } }, select: { id: true, title: true } }),
      this.prisma.courseMaterial.findMany({ where: { organizationId, deletedAt: null, status: 'active', id: { in: ids('material') } }, select: { id: true, title: true } }),
      this.prisma.longread.findMany({ where: { organizationId, deletedAt: null, archivedAt: null, id: { in: ids('longread') } }, select: { id: true, title: true } }),
    ]);
    return new Map([
      ...checklists.map((item) => [`checklist:${item.id}`, item.title] as const),
      ...courses.map((item) => [`course:${item.id}`, item.title] as const),
      ...materials.map((item) => [`material:${item.id}`, item.title] as const),
      ...longreads.map((item) => [`longread:${item.id}`, item.title] as const),
    ]);
  }

  private async present(organizationId: string, rows: Row[]) {
    const [titles, departments] = await Promise.all([
      this.titles(organizationId, rows),
      this.prisma.department.findMany({ where: { organizationId, id: { in: [...new Set(rows.flatMap((row) => (row.departmentId ? [row.departmentId] : [])))] } }, select: { id: true, name: true } }),
    ]);
    const names = new Map(departments.map((department) => [department.id, department.name]));
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      departmentId: row.departmentId,
      departmentName: row.departmentId ? names.get(row.departmentId) ?? null : null,
      kind: row.kind as WorkplaceKind,
      targetId: row.targetId,
      targetTitle: titles.get(`${row.kind}:${row.targetId}`) ?? null,
      token: row.token,
      latitude: row.latitude,
      longitude: row.longitude,
      mapOnly: row.mapOnly,
      updatedAt: row.updatedAt,
    }));
  }

  async list(organizationId: string) {
    const rows = await this.prisma.workplace.findMany({ where: { organizationId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: MAX_WORKPLACES });
    return this.present(organizationId, rows);
  }

  private async assertTarget(organizationId: string, kind: WorkplaceKind, targetId: string) {
    const exists = (await this.titles(organizationId, [{ kind, targetId }])).has(`${kind}:${targetId}`);
    if (!exists) throw new BadRequestException('The object of the workplace does not exist');
  }

  /** A place of the map alone is only a point of one checklist: without the point or with another object it would mean nothing. */
  private assertMapOnly(mapOnly: boolean, kind: WorkplaceKind, latitude: number | null) {
    if (mapOnly && (kind !== 'checklist' || latitude === null)) throw new BadRequestException('A place of the map alone needs a checklist and a point');
  }

  private async assertDepartment(organizationId: string, departmentId: string | null | undefined) {
    if (!departmentId) return;
    if (!(await this.prisma.department.count({ where: { id: departmentId, organizationId } }))) throw new BadRequestException('Department not found');
  }

  async create(organizationId: string, actorId: string, input: z.infer<typeof createWorkplaceSchema>) {
    if ((await this.prisma.workplace.count({ where: { organizationId } })) >= MAX_WORKPLACES) throw new BadRequestException('Too many workplaces');
    await this.assertTarget(organizationId, input.kind, input.targetId);
    await this.assertDepartment(organizationId, input.departmentId);
    this.assertMapOnly(input.mapOnly ?? false, input.kind, input.latitude ?? null);
    const row = await this.prisma.workplace.create({
      data: {
        organizationId, name: input.name, departmentId: input.departmentId ?? null, kind: input.kind, targetId: input.targetId,
        latitude: input.latitude ?? null, longitude: input.longitude ?? null, mapOnly: input.mapOnly ?? false, token: randomBytes(18).toString('base64url'), createdById: actorId,
      },
    });
    await this.auditLog.record({ organizationId, actorId, action: 'workplace.created', targetType: 'workplace', targetId: row.id, summary: `Created the workplace «${row.name}»`, metadata: { kind: row.kind } });
    return (await this.present(organizationId, [row]))[0]!;
  }

  async update(organizationId: string, actorId: string, id: string, input: z.infer<typeof updateWorkplaceSchema>) {
    const current = await this.prisma.workplace.findFirst({ where: { id, organizationId } });
    if (!current) throw new NotFoundException('Workplace not found');
    const kind = (input.kind ?? current.kind) as WorkplaceKind;
    const targetId = input.targetId ?? current.targetId;
    if (input.kind !== undefined || input.targetId !== undefined) await this.assertTarget(organizationId, kind, targetId);
    if (input.departmentId !== undefined) await this.assertDepartment(organizationId, input.departmentId);
    // Both halves of the point are written together; a change of only one half is read against the stored other half.
    const latitude = input.latitude !== undefined ? input.latitude : current.latitude;
    const longitude = input.longitude !== undefined ? input.longitude : current.longitude;
    if ((latitude === null) !== (longitude === null)) throw new BadRequestException('Latitude and longitude go together');
    this.assertMapOnly(input.mapOnly ?? current.mapOnly, kind, latitude);
    const row = await this.prisma.workplace.update({
      where: { id },
      data: { name: input.name, departmentId: input.departmentId, kind, targetId, latitude, longitude, mapOnly: input.mapOnly },
    });
    await this.auditLog.record({ organizationId, actorId, action: 'workplace.updated', targetType: 'workplace', targetId: id, summary: `Changed the workplace «${row.name}»`, metadata: { kind: row.kind } });
    return (await this.present(organizationId, [row]))[0]!;
  }

  async remove(organizationId: string, actorId: string, id: string) {
    const current = await this.prisma.workplace.findFirst({ where: { id, organizationId }, select: { id: true, name: true } });
    if (!current) throw new NotFoundException('Workplace not found');
    await this.prisma.workplace.delete({ where: { id } });
    await this.auditLog.record({ organizationId, actorId, action: 'workplace.deleted', targetType: 'workplace', targetId: id, summary: `Deleted the workplace «${current.name}»` });
  }

  /** What the QR code opens for the signed-in person of the same organization; the printed code carries only the token. */
  async resolve(organizationId: string, token: string) {
    const row = await this.prisma.workplace.findFirst({ where: { token, organizationId, mapOnly: false } });
    if (!row) throw new NotFoundException('Workplace not found');
    const [item] = await this.present(organizationId, [row]);
    if (!item?.targetTitle) throw new NotFoundException('The object of the workplace no longer exists');
    return { id: item.id, name: item.name, departmentName: item.departmentName, kind: item.kind, targetId: item.targetId, targetTitle: item.targetTitle };
  }

  async getGeoRules(organizationId: string) {
    const row = await this.prisma.checklistWorkplaceSettings.findUnique({ where: { organizationId }, select: { defaultGeolocationPolicy: true, geoRadiusMeters: true, lowThreshold: true, requireSitePhoto: true } });
    return { policy: row?.defaultGeolocationPolicy ?? 'off', radiusMeters: row?.geoRadiusMeters ?? DEFAULT_RADIUS, lowThreshold: row?.lowThreshold ?? DEFAULT_LOW_THRESHOLD, requirePhoto: row?.requireSitePhoto ?? false };
  }

  async setGeoRules(organizationId: string, actorId: string, input: z.infer<typeof geoRulesSchema>) {
    const data = { ...(input.policy !== undefined ? { defaultGeolocationPolicy: input.policy } : {}), ...(input.radiusMeters !== undefined ? { geoRadiusMeters: input.radiusMeters } : {}), ...(input.requirePhoto !== undefined ? { requireSitePhoto: input.requirePhoto } : {}) };
    await this.prisma.checklistWorkplaceSettings.upsert({ where: { organizationId }, create: { organizationId, ...data }, update: data });
    await this.auditLog.record({ organizationId, actorId, action: 'workplace.geo_rules_updated', targetType: 'organization', targetId: organizationId, summary: 'Changed the rules of the checklist geolocation', metadata: { ...input } });
    return this.getGeoRules(organizationId);
  }

  /**
   * The checks of the period with a captured place, one point per session (where it started, else where it ended), each measured
   * against the nearest workplace that opens the same checklist and has a point. Raw coordinates are the sensitive part of a
   * session, so the map is for the administrator and a read is written to the audit log the way an override read is.
   */
  /** Stage 28.6: without a viewer the whole organization; a viewer who is not the administrator sees their part only. */
  async geoMap(organizationId: string, actorId: string, days: number, viewer?: TeamScopeActor) {
    const visible = viewer && !viewer.roles.includes('admin') ? await this.viewerScope(viewer) : {};
    const { rules, truncated, points } = await this.loadPoints(organizationId, days, visible);
    if (points.length > 0) {
      await this.auditLog.record({ organizationId, actorId, action: 'checklist_location.accessed', targetType: 'organization', targetId: organizationId, summary: 'Opened the check map with the exact coordinates of checks', metadata: { days, points: points.length } });
    }
    return { rules, days, truncated, points };
  }

  /** How many checks of the period were made outside the allowed distance. A bare number: no coordinates leave the service, so no audit entry. */
  async outOfZoneCount(organizationId: string, days = 30): Promise<number> {
    const { points } = await this.loadPoints(organizationId, days);
    return points.filter((point) => point.state === 'far').length;
  }

  /** The rule of the checklist analytics: the sheets the viewer may open there; a manager also only their team. */
  private async viewerScope(viewer: TeamScopeActor): Promise<Prisma.ChecklistInstanceWhereInput> {
    const sheets = await new ChecklistSheetAnalytics(this.prisma).accessible(viewer.organizationId, viewer);
    return { checklistId: { in: sheets.map((sheet) => sheet.id) }, ...(isManagerTeamScoped(viewer) ? { user: await this.orgAccessScope.user(viewer) } : {}) };
  }

  private async loadPoints(organizationId: string, days: number, visible: Prisma.ChecklistInstanceWhereInput = {}) {
    const since = new Date(currentTime().getTime() - days * DAY_MS);
    const [rules, captures, workplaces, own] = await Promise.all([
      this.getGeoRules(organizationId),
      this.prisma.checklistLocationCapture.findMany({
        where: { organizationId, status: 'captured', latitude: { not: null }, longitude: { not: null }, capturedAt: { gte: since }, session: { deletedAt: null, instance: { deletedAt: null, ...visible } } },
        orderBy: [{ capturedAt: 'desc' }, { id: 'asc' }],
        take: MAP_LIMIT,
        select: {
          id: true, capturePoint: true, latitude: true, longitude: true, accuracyMeters: true, capturedAt: true, sessionId: true,
          session: { select: { observerId: true, instance: { select: { userId: true, checklistId: true, percentage: true, scored: true, checklist: { select: { title: true } } } } } },
        },
      }),
      this.prisma.workplace.findMany({ where: { organizationId, kind: 'checklist', latitude: { not: null }, longitude: { not: null } }, select: { id: true, name: true, targetId: true, latitude: true, longitude: true } }),
      selfFilledPlaces(this.prisma, organizationId, since, visible),
    ]);

    const picked = [
      ...onePerSession(captures).map((capture) => ({ ...capture, sessionId: capture.sessionId as string | null, observerId: capture.session.observerId, instance: capture.session.instance })),
      ...own,
    ];
    const userIds = [...new Set(picked.flatMap((capture) => [capture.observerId, capture.instance.userId]))];
    const users = await this.prisma.user.findMany({ where: { organizationId, id: { in: userIds } }, select: { id: true, firstName: true, lastName: true, email: true } });
    const people = new Map(users.map((user) => [user.id, user]));

    const points = picked.map((capture) => {
      const instance = capture.instance;
      const latitude = capture.latitude!;
      const longitude = capture.longitude!;
      let nearest: { id: string; name: string; latitude: number; longitude: number; distance: number } | null = null;
      for (const place of workplaces) {
        if (place.targetId !== instance.checklistId) continue;
        const distance = distanceMeters(latitude, longitude, place.latitude!, place.longitude!);
        if (!nearest || distance < nearest.distance) nearest = { id: place.id, name: place.name, latitude: place.latitude!, longitude: place.longitude!, distance };
      }
      const percentage = instance.scored ? instance.percentage : 100;
      return {
        id: capture.id,
        sessionId: capture.sessionId,
        at: capture.capturedAt,
        capturePoint: capture.capturePoint,
        checklistId: instance.checklistId,
        checklistTitle: instance.checklist.title,
        observerName: personName(people.get(capture.observerId)),
        subjectName: personName(people.get(instance.userId)),
        percentage,
        latitude,
        longitude,
        accuracyMeters: capture.accuracyMeters,
        workplace: nearest ? { id: nearest.id, name: nearest.name, latitude: nearest.latitude, longitude: nearest.longitude } : null,
        distanceMeters: nearest ? nearest.distance : null,
        state: geoState(nearest ? nearest.distance : null, rules.radiusMeters, percentage, rules.lowThreshold),
      };
    }).sort((a, b) => b.at.getTime() - a.at.getTime() || a.id.localeCompare(b.id));

    return { rules, truncated: captures.length >= MAP_LIMIT || own.length >= MAP_LIMIT, points };
  }
}
