// Stage 28.6: what «Карта проверок» and «Отчёты» of the reference show: checklists, the places they were run at (the reference
// generates them with the same small random sequence, so the numbers match), the rules of the distance and three timetables.
import { randomBytes } from 'node:crypto';

const DAY = 86_400_000;

const CHECKLISTS = [
  ['Открытие смены', 'published', 'Что проверить до открытия'],
  ['Проверка безопасности рабочего места', 'published', '7 пунктов, все обязательные'],
  ['Приёмка товара', 'draft', 'Сверка с накладной'],
  ['Чек-лист первого дня', 'published', ''],
];

const SITES = [
  ['Магазин «Абай»', 43.2389, 76.9457],
  ['Магазин «Мега»', 43.202, 76.893],
  ['Магазин «Сарыарка»', 51.1801, 71.446],
  ['Магазин «Хан Шатыр»', 51.1327, 71.403],
  ['Склад Алматы-Север', 43.315, 76.93],
  ['Склад Астана', 51.09, 71.52],
  ['Колл-центр', 43.2551, 76.9126],
  ['Магазин «Шымкент Плаза»', 42.317, 69.595],
  ['Магазин «Караганда»', 49.806, 73.085],
  ['Офис Атырау', 47.107, 51.903],
];

/** The three QR codes of the reference screen «QR рабочих мест»: name, department of the data set, what the code opens. */
const QR_PLACES = [
  ['Касса №1', 1, 'checklist'],
  ['Склад: зона приёмки', 2, 'course'],
  ['Колл-центр: рабочее место', 3, 'course'],
];

/** The checks of the reference: two to four per site; the order of the calls of `next` is part of the data. */
function referenceChecks(now, learnerIds) {
  let seed = 7;
  const next = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  return SITES.flatMap(([site, siteLat, siteLng], i) => {
    const count = 2 + Math.floor(next() * 3);
    return Array.from({ length: count }, (_, k) => {
      const off = next() < 0.18 ? 300 + Math.floor(next() * 2500) : Math.floor(next() * 110);
      const angle = next() * 6.28;
      const delta = off / 111_000;
      const score = Math.round(52 + next() * 47);
      return {
        key: `g${i}_${k}`, site, siteLat, siteLng, checklist: k % CHECKLISTS.length, user: learnerIds[(i + k) % learnerIds.length], score,
        latitude: +(siteLat + Math.sin(angle) * delta).toFixed(5),
        longitude: +(siteLng + (Math.cos(angle) * delta) / Math.cos((siteLat * Math.PI) / 180)).toFixed(5),
        at: new Date(now - Math.floor(next() * 28) * DAY - Math.floor(next() * 8) * 3_600_000),
        accuracy: Math.round(5 + next() * 40),
      };
    });
  });
}

const token = () => randomBytes(18).toString('base64url');

async function seedWorkplaces(prisma, data, demoId, org, admin, checks, checklistId) {
  const first = data.courses[0];
  // The third code of the reference opens a material, which a QR code of the app cannot do yet: it opens the course.
  const targets = { checklist: checklistId(0), course: first && demoId('course', first.id) };
  const start = Date.parse(`${data.fixedTime}Z`) - 40 * DAY;
  const places = QR_PLACES.filter(([, , kind]) => targets[kind]).map(([name, dep, kind], index) => ({
    id: demoId('workplace', `qr${index}`), name, departmentId: demoId('dept', (data.departments[dep] ?? data.departments[0]).id), kind, targetId: targets[kind], createdAt: new Date(start + index * 1000),
  }));
  const bySite = new Map(checks.map((check) => [`${check.site}:${check.checklist}`, check]));
  const sites = [...bySite].map(([key, check], index) => ({
    id: demoId('workplace', key), name: check.site, kind: 'checklist', targetId: checklistId(check.checklist), latitude: check.siteLat, longitude: check.siteLng, createdAt: new Date(start + (index + 10) * 1000),
  }));
  await prisma.workplace.createMany({ data: [...places, ...sites].map((row) => ({ ...row, organizationId: org, createdById: admin, token: token() })), skipDuplicates: true });
}

async function seedChecks(prisma, data, demoId, org, admin) {
  const learners = data.users.filter((user) => user.role === 'learner').map((user) => demoId('user', user.id));
  const checks = referenceChecks(Date.parse(`${data.fixedTime}Z`), learners);
  const checklistId = (index) => demoId('checklist', `${index}`);
  await prisma.checklist.createMany({
    data: CHECKLISTS.map(([title, status, description], index) => ({ id: checklistId(index), organizationId: org, title, status, description: description || null, createdBy: admin })),
    skipDuplicates: true,
  });
  await seedWorkplaces(prisma, data, demoId, org, admin, checks, checklistId);
  await prisma.checklistInstance.createMany({
    data: checks.map((check) => ({
      id: demoId('check-instance', check.key), organizationId: org, checklistId: checklistId(check.checklist), userId: check.user, assignedBy: admin,
      status: 'completed', totalScore: check.score, maxScore: 100, percentage: check.score, passed: check.score >= 80, scored: true, completedAt: check.at, createdAt: check.at,
    })),
    skipDuplicates: true,
  });
  await prisma.checklistSession.createMany({
    data: checks.map((check) => ({
      id: demoId('check-session', check.key), organizationId: org, instanceId: demoId('check-instance', check.key), observerId: check.user,
      status: 'completed', scheduledAt: check.at, startedAt: check.at, locationCapturePolicy: 'required', createdAt: check.at,
    })),
    skipDuplicates: true,
  });
  await prisma.checklistLocationCapture.createMany({
    data: checks.map((check) => ({
      id: demoId('check-location', check.key), organizationId: org, sessionId: demoId('check-session', check.key), capturePoint: 'start', status: 'captured',
      latitude: check.latitude, longitude: check.longitude, accuracyMeters: check.accuracy, capturedBy: check.user, capturedAt: check.at,
    })),
    skipDuplicates: true,
  });
  await prisma.checklistWorkplaceSettings.createMany({
    data: [{ organizationId: org, moduleEnabled: true, defaultGeolocationPolicy: 'required', geoRadiusMeters: 150, requireSitePhoto: true }],
    skipDuplicates: true,
  });
}

/** «Расписание 3» of the reference; the next run is after the fixed time of the data set, so nothing is made by itself. */
async function seedSchedules(prisma, data, demoId, org, admin) {
  const manager = data.users.find((user) => user.role === 'manager');
  const next = (days) => new Date(Date.parse(`${data.fixedTime}Z`) + days * DAY);
  const rows = [
    ['Прохождение курсов', 'crs', 'weekly', 'xlsx', true, 7],
    ['Просрочки', 'ovr', 'daily', 'csv', true, 1],
    ['Подразделения', 'dep', 'monthly', 'pdf', false, 17],
  ];
  await prisma.reportSchedule.createMany({
    data: rows.map(([name, kind, frequency, format, enabled, days], index) => ({
      id: demoId('schedule', kind), organizationId: org, ownerId: admin, name, kind, config: { period: '30' }, frequency, format, enabled,
      recipientIds: [], mailToId: index === 1 && manager ? demoId('user', manager.id) : admin,
      nextRunAt: next(days), createdAt: new Date(next(-30).getTime() - index * 1000),
    })),
    skipDuplicates: true,
  });
}

export async function seedChecksAndReports(prisma, data, demoId, org, admin) {
  await seedChecks(prisma, data, demoId, org, admin);
  await seedSchedules(prisma, data, demoId, org, admin);
}
