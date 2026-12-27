/// <reference types="jest" />

import { BadRequestException, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';

import { PrismaService } from '../database/prisma.service.js';
import { AuditLogService } from '../modules/audit-log/public.js';
import { WorkplacesService } from '../modules/workplaces/workplaces.service.js';
import { assertSafeTestDatabase } from './database-test-safety.js';

describe('workplace QR codes and the check map (PostgreSQL, stage 27.18)', () => {
  let prisma: PrismaService;
  let service: WorkplacesService;
  let org: string;
  let foreign: string;
  let admin: string;
  let worker: string;
  let observer: string;
  let checklistId: string;
  let courseId: string;
  let departmentId: string;

  const user = async (organizationId: string, last: string) =>
    (await prisma.user.create({ data: { organizationId, email: `${randomUUID()}@example.test`, firstName: 'Тест', lastName: last, passwordHash: 'unused' } })).id;
  /** A finished check with the place where it started; 0.001 degree of latitude is about 111 m. */
  const check = async (title: string, percentage: number, latitude: number, longitude: number, point: 'start' | 'end' = 'start') => {
    const id = (await prisma.checklist.create({ data: { organizationId: org, title, createdBy: admin } })).id;
    return { checklist: id, ...(await capture(id, percentage, latitude, longitude, point)) };
  };
  const capture = async (forChecklist: string, percentage: number, latitude: number, longitude: number, point: 'start' | 'end') => {
    const instance = await prisma.checklistInstance.create({ data: { organizationId: org, checklistId: forChecklist, userId: worker, status: 'completed', percentage, scored: true, completedAt: new Date() } });
    const session = await prisma.checklistSession.create({ data: { organizationId: org, instanceId: instance.id, observerId: observer, status: 'completed', timezone: 'UTC', locationCapturePolicy: 'optional' } });
    await prisma.checklistLocationCapture.create({ data: { organizationId: org, sessionId: session.id, capturePoint: point, status: 'captured', latitude, longitude, accuracyMeters: 12, capturedBy: observer } });
    return { session: session.id };
  };

  beforeAll(async () => {
    assertSafeTestDatabase(process.env.DATABASE_URL, { allowExternalHost: process.env.ALLOW_EXTERNAL_TEST_DATABASE === 'true' });
    prisma = new PrismaService();
    await prisma.$connect();
    service = new WorkplacesService(prisma, new AuditLogService(prisma));
    org = (await prisma.organization.create({ data: { name: 'Workplaces', slug: randomUUID() } })).id;
    foreign = (await prisma.organization.create({ data: { name: 'Workplaces foreign', slug: randomUUID() } })).id;
    admin = await user(org, 'Админ');
    worker = await user(org, 'Сотрудник');
    observer = await user(org, 'Проверяющий');
    departmentId = (await prisma.department.create({ data: { organizationId: org, name: 'Склад' } })).id;
    checklistId = (await prisma.checklist.create({ data: { organizationId: org, title: 'Открытие смены', createdBy: admin } })).id;
    courseId = (await prisma.course.create({ data: { organizationId: org, title: 'Пожарная безопасность', slug: randomUUID() } })).id;
  });

  afterAll(async () => {
    if (!prisma) return;
    try {
      const where = { organizationId: { in: [org, foreign].filter(Boolean) } };
      await prisma.auditLog.deleteMany({ where });
      await prisma.workplace.deleteMany({ where });
      await prisma.checklistLocationCapture.deleteMany({ where });
      await prisma.checklistSession.deleteMany({ where });
      await prisma.checklistInstance.deleteMany({ where });
      await prisma.checklistWorkplaceSettings.deleteMany({ where });
      await prisma.checklist.deleteMany({ where });
      await prisma.checklistFolder.deleteMany({ where });
      await prisma.course.deleteMany({ where });
      await prisma.courseMaterial.deleteMany({ where });
      await prisma.department.deleteMany({ where });
      await prisma.user.deleteMany({ where });
      await prisma.organization.deleteMany({ where: { id: { in: [org, foreign].filter(Boolean) } } });
    } finally {
      await prisma.$disconnect();
    }
  });

  it('creates, lists, changes and deletes a workplace and writes the journal', async () => {
    const created = await service.create(org, admin, { name: 'Касса №1', departmentId, kind: 'checklist', targetId: checklistId, latitude: 43.2, longitude: 76.9 });
    expect(created).toMatchObject({ name: 'Касса №1', departmentName: 'Склад', targetTitle: 'Открытие смены', kind: 'checklist' });
    expect(created.token).toHaveLength(24);
    const changed = await service.update(org, admin, created.id, { name: 'Касса №2', kind: 'course', targetId: courseId });
    expect(changed).toMatchObject({ name: 'Касса №2', targetTitle: 'Пожарная безопасность', latitude: 43.2 });
    expect((await service.list(org)).map((item) => item.name)).toEqual(['Касса №2']);
    await service.remove(org, admin, created.id);
    expect(await service.list(org)).toEqual([]);
    const actions = (await prisma.auditLog.findMany({ where: { organizationId: org, targetType: 'workplace' }, select: { action: true } })).map((row) => row.action).sort();
    expect(actions).toEqual(['workplace.created', 'workplace.deleted', 'workplace.updated']);
  });

  it('refuses an object or department of another organization and half of a point', async () => {
    const alien = (await prisma.checklist.create({ data: { organizationId: foreign, title: 'Чужой', createdBy: await user(foreign, 'Чужой') } })).id;
    await expect(service.create(org, admin, { name: 'X', kind: 'checklist', targetId: alien } as never)).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.create(org, admin, { name: 'X', kind: 'course', targetId: randomUUID() } as never)).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.create(org, admin, { name: 'X', kind: 'checklist', targetId: checklistId, departmentId: randomUUID() } as never)).rejects.toBeInstanceOf(BadRequestException);
    const place = await service.create(org, admin, { name: 'Без точки', kind: 'checklist', targetId: checklistId } as never);
    await expect(service.update(org, admin, place.id, { latitude: 10 })).rejects.toBeInstanceOf(BadRequestException);
    await service.remove(org, admin, place.id);
  });

  it('resolves a code only inside its organization and only while its object exists', async () => {
    const place = await service.create(org, admin, { name: 'Склад: приёмка', kind: 'course', targetId: courseId } as never);
    expect(await service.resolve(org, place.token)).toMatchObject({ name: 'Склад: приёмка', kind: 'course', targetTitle: 'Пожарная безопасность' });
    await expect(service.resolve(foreign, place.token)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.resolve(org, 'not-a-real-token-0000')).rejects.toBeInstanceOf(NotFoundException);
    await prisma.course.update({ where: { id: courseId }, data: { deletedAt: new Date() } });
    await expect(service.resolve(org, place.token)).rejects.toBeInstanceOf(NotFoundException);
    await prisma.course.update({ where: { id: courseId }, data: { deletedAt: null } });
    await service.remove(org, admin, place.id);
  });

  it('opens a material of the library and forgets it once it is archived', async () => {
    const material = await prisma.courseMaterial.create({ data: { organizationId: org, title: 'Положение о безопасности', slug: randomUUID() } });
    const place = await service.create(org, admin, { name: 'Колл-центр', kind: 'material', targetId: material.id } as never);
    expect(await service.resolve(org, place.token)).toMatchObject({ kind: 'material', targetId: material.id, targetTitle: 'Положение о безопасности' });
    await prisma.courseMaterial.update({ where: { id: material.id }, data: { status: 'archived' } });
    await expect(service.resolve(org, place.token)).rejects.toBeInstanceOf(NotFoundException);
    await service.remove(org, admin, place.id);
  });

  it('keeps a place of the map without a code: it needs a point and a checklist and does not open', async () => {
    await expect(service.create(org, admin, { name: 'Без точки', kind: 'checklist', targetId: checklistId, mapOnly: true } as never)).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.create(org, admin, { name: 'Курс', kind: 'course', targetId: courseId, latitude: 43.2, longitude: 76.9, mapOnly: true } as never)).rejects.toBeInstanceOf(BadRequestException);
    const place = await service.create(org, admin, { name: 'Склад', kind: 'checklist', targetId: checklistId, latitude: 43.2, longitude: 76.9, mapOnly: true } as never);
    expect(place.mapOnly).toBe(true);
    await expect(service.resolve(org, place.token)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.update(org, admin, place.id, { latitude: null, longitude: null })).rejects.toBeInstanceOf(BadRequestException);
    expect((await service.update(org, admin, place.id, { mapOnly: false })).mapOnly).toBe(false);
    await service.remove(org, admin, place.id);
  });

  it('keeps the rules of the distance and the policy in the settings of the organization', async () => {
    expect(await service.getGeoRules(org)).toEqual({ policy: 'off', radiusMeters: 150, lowThreshold: 70, requirePhoto: false });
    expect(await service.setGeoRules(org, admin, { radiusMeters: 300 })).toMatchObject({ radiusMeters: 300, policy: 'off' });
    expect(await service.setGeoRules(org, admin, { policy: 'required' })).toMatchObject({ radiusMeters: 300, policy: 'required' });
    expect(await service.setGeoRules(org, admin, { requirePhoto: true })).toMatchObject({ requirePhoto: true, policy: 'required', radiusMeters: 300 });
    expect(await service.getGeoRules(foreign)).toMatchObject({ radiusMeters: 150, policy: 'off', requirePhoto: false });
  });

  it('measures every check against the nearest workplace of its checklist and marks the states', async () => {
    await service.setGeoRules(org, admin, { radiusMeters: 150 });
    const sheet = (await prisma.checklist.create({ data: { organizationId: org, title: 'Обход склада', createdBy: admin } })).id;
    await service.create(org, admin, { name: 'Склад A', kind: 'checklist', targetId: sheet, latitude: 43.2, longitude: 76.9 } as never);
    await service.create(org, admin, { name: 'Склад B', kind: 'checklist', targetId: sheet, latitude: 43.3, longitude: 77 } as never);
    const near = await capture(sheet, 95, 43.2005, 76.9, 'start'); // about 55 m from A
    const weak = await capture(sheet, 40, 43.2, 76.9005, 'start'); // in the zone, a low result
    const far = await capture(sheet, 90, 43.21, 76.9, 'start'); // about 1.1 km from A
    const other = await check('Без места', 90, 43.2, 76.9); // no workplace opens this checklist
    // The end capture is only used when there is no start one.
    const endOnly = await capture(sheet, 80, 43.3003, 77, 'end');

    const map = await service.geoMap(org, admin, 30);
    const byId = new Map(map.points.map((point) => [point.sessionId, point]));
    expect(byId.get(near.session)).toMatchObject({ state: 'ok', workplace: { name: 'Склад A' } });
    expect(byId.get(near.session)!.distanceMeters).toBeLessThan(100);
    expect(byId.get(weak.session)).toMatchObject({ state: 'warn' });
    expect(byId.get(far.session)).toMatchObject({ state: 'far', workplace: { name: 'Склад A' } });
    expect(byId.get(far.session)!.distanceMeters).toBeGreaterThan(1000);
    expect(byId.get(other.session)).toMatchObject({ state: 'unknown', workplace: null, distanceMeters: null });
    expect(byId.get(endOnly.session)).toMatchObject({ state: 'ok', capturePoint: 'end', workplace: { name: 'Склад B' } });
    expect(map.rules.radiusMeters).toBe(150);
    // The home page tile counts the far checks of the period without writing the coordinates to the audit log.
    const readsBefore = await prisma.auditLog.count({ where: { organizationId: org, action: 'checklist_location.accessed' } });
    expect(await service.outOfZoneCount(org, 30)).toBe(1);
    expect(await service.outOfZoneCount(foreign, 30)).toBe(0);
    expect(await prisma.auditLog.count({ where: { organizationId: org, action: 'checklist_location.accessed' } })).toBe(readsBefore);

    // A wider radius turns the far check into a good one; the map of another organization is empty.
    await service.setGeoRules(org, admin, { radiusMeters: 2000 });
    expect((await service.geoMap(org, admin, 30)).points.find((point) => point.sessionId === far.session)!.state).toBe('ok');
    expect((await service.geoMap(foreign, admin, 30)).points).toEqual([]);
  });

  it('leaves out old checks and writes the reading of coordinates to the journal', async () => {
    const before = await prisma.auditLog.count({ where: { organizationId: org, action: 'checklist_location.accessed' } });
    const old = await check('Старая', 90, 43.2, 76.9);
    await prisma.checklistLocationCapture.updateMany({ where: { sessionId: old.session }, data: { capturedAt: new Date(Date.now() - 40 * 86_400_000) } });
    expect((await service.geoMap(org, admin, 30)).points.some((point) => point.sessionId === old.session)).toBe(false);
    expect((await service.geoMap(org, admin, 90)).points.some((point) => point.sessionId === old.session)).toBe(true);
    expect(await prisma.auditLog.count({ where: { organizationId: org, action: 'checklist_location.accessed' } })).toBe(before + 2);
  });

  it('shows a viewer other than the administrator only their part of the map (stage 28.6)', async () => {
    const own = await check('Свой обход', 90, 43.2, 76.9);
    const stranger = await user(org, 'Чужая команда');
    const sessionsOf = async (viewer: { id: string; roles: ('manager' | 'mentor' | 'admin')[] }) =>
      (await service.geoMap(org, viewer.id, 30, { ...viewer, organizationId: org })).points.map((point) => point.sessionId);
    expect(await sessionsOf({ id: admin, roles: ['admin'] })).toContain(own.session);
    // A manager without a team sees nothing; the person who ran the check sees its sheet.
    expect(await sessionsOf({ id: stranger, roles: ['manager'] })).toEqual([]);
    // The rule of the checklist analytics: a sheet of a closed folder is not for every mentor, but stays for who ran a check.
    const folder = await prisma.checklistFolder.create({ data: { organizationId: org, name: 'Закрытая', createdBy: admin, visibleToStaff: false } });
    await prisma.checklist.update({ where: { id: own.checklist }, data: { folderId: folder.id } });
    expect(await sessionsOf({ id: stranger, roles: ['mentor'] })).not.toContain(own.session);
    expect(await sessionsOf({ id: observer, roles: ['mentor'] })).toContain(own.session);
  });
});
