// Stage 28.8: the organization part of the demo data of the reference — courses of positions, auto-assignment rules,
// competencies with levels, a saved snapshot of the structure, one transfer and the three own fields of a person.
// The values repeat the data the mockup makes for itself (block b21 and A5 of mockup.html).

const DAY_MS = 86_400_000;

async function positionCourses(prisma, data, demoId, org) {
  await prisma.positionCourse.createMany({
    data: data.positions.flatMap((p) => (p.courses ?? []).map((c, i) => ({
      id: demoId('poscourse', `${p.id}:${c}`), organizationId: org, positionId: demoId('pos', p.id), courseId: demoId('course', c),
      createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, i)),
    }))),
    skipDuplicates: true,
  });
}

async function assignmentRules(prisma, data, demoId, org) {
  const cashier = data.positions.find((p) => /Касс/i.test(p.name)) ?? data.positions[0];
  const rules = [
    { key: 'ar1', name: 'Адаптация для всех новых сотрудников', trigger: 'join', positionId: null, dueDays: 14, unassign: false, course: data.courses[0].id },
    { key: 'ar2', name: 'Кассирам: курс по кассе при переводе', trigger: 'any', positionId: demoId('pos', cashier.id), dueDays: 10, unassign: true, course: data.courses[1].id },
  ];
  for (const [index, { key, course, ...rule }] of rules.entries()) {
    const id = demoId('arule', key);
    await prisma.assignmentRule.createMany({ data: [{ id, organizationId: org, ...rule, createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, index)) }], skipDuplicates: true });
    await prisma.assignmentRuleCourse.createMany({ data: [{ ruleId: id, courseId: demoId('course', course) }], skipDuplicates: true });
  }
}

async function competencies(prisma, data, demoId, org) {
  const course = (i) => demoId('course', data.courses[i].id);
  const list = [
    ['k1', 'Работа с кассой', [1]],
    ['k2', 'Охрана труда', [0, 2]],
    ['k3', 'Сервис и продажи', [0]],
    ['k4', 'Складская логистика', [2]],
  ];
  await prisma.competency.createMany({
    data: list.map(([key, name], i) => ({ id: demoId('comp', key), organizationId: org, name, createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, i)) })),
    skipDuplicates: true,
  });
  await prisma.competencyCourse.createMany({
    data: list.flatMap(([key, , courses]) => courses.map((i) => ({ competencyId: demoId('comp', key), courseId: course(i), organizationId: org }))),
    skipDuplicates: true,
  });
  const levels = data.positions.slice(0, 4).flatMap((p, i) => [
    ['k1', i === 0 ? 3 : 1], ['k2', 2], ['k3', i % 2 ? 2 : 1], ['k4', i === 2 ? 3 : 0],
  ].filter(([, level]) => level > 0).map(([key, level]) => ({ competencyId: demoId('comp', key), positionId: demoId('pos', p.id), organizationId: org, level })));
  await prisma.positionCompetency.createMany({ data: levels, skipDuplicates: true });
}

async function history(prisma, data, demoId, org, admin, now) {
  await prisma.orgStructureSnapshot.createMany({
    data: [{
      id: demoId('snapshot', 'sn1'), organizationId: org, name: 'До реорганизации', createdById: admin, createdAt: new Date(now.getTime() - 45 * DAY_MS),
      tree: data.departments.map((d, i) => ({ id: demoId('dept', d.id), parentId: d.parent ? demoId('dept', d.parent) : null, name: i === 2 ? `${d.name} (старый отдел)` : d.name })),
    }],
    skipDuplicates: true,
  });
  // «Перевод по заявлению»: the person was in another department until twelve days ago.
  const person = data.users[5];
  const from = data.departments[person.department === data.departments[1].id ? 2 : 1];
  const movedAt = new Date(now.getTime() - 12 * DAY_MS);
  await prisma.departmentMembership.updateMany({
    where: { id: demoId('dmem', person.id), organizationId: org },
    data: { effectiveFrom: movedAt, note: 'Перевод по заявлению' },
  });
  await prisma.departmentMembership.createMany({
    data: [{
      id: demoId('dmem-before', person.id), organizationId: org, userId: demoId('user', person.id), departmentId: demoId('dept', from.id),
      isPrimary: true, effectiveFrom: new Date(movedAt.getTime() - 200 * DAY_MS), effectiveTo: movedAt, createdAt: new Date(movedAt.getTime() - 200 * DAY_MS),
    }],
    skipDuplicates: true,
  });
}

async function userFields(prisma, demoId, org, now) {
  const labels = (ru, en, kk, zh) => ({ ru, en, kk, zh });
  const city = (ru, en, zh) => ({ key: en.toLowerCase(), labels: { ru, en, kk: ru, zh } });
  const fields = [
    { key: 'employee_number', labels: labels('Табельный номер', 'Employee number', 'Табель нөмірі', '工号'), type: 'text', required: true, isUnique: true, searchable: true, inFilters: false, visibleTo: ['manager'] },
    { key: 'hire_date', labels: labels('Дата приёма', 'Hire date', 'Қабылдау күні', '入职日期'), type: 'date', visibleTo: ['manager', 'self'] },
    { key: 'city', labels: labels('Город', 'City', 'Қала', '城市'), type: 'list', visibleTo: ['manager', 'self'], options: [city('Алматы', 'Almaty', '阿拉木图'), city('Астана', 'Astana', '阿斯塔纳'), city('Шымкент', 'Shymkent', '奇姆肯特')] },
  ];
  await prisma.userFieldDefinition.createMany({
    data: fields.map((field, i) => ({ id: demoId('userfield', field.key), organizationId: org, sortOrder: (i + 1) * 10, ...field })),
    skipDuplicates: true,
  });
  // The demo set replaces the ready-made one the app would add by itself.
  await prisma.organization.updateMany({ where: { id: org, userFieldsSeededAt: null }, data: { userFieldsSeededAt: now } });
}

export async function seedOrganization(prisma, data, demoId, org, admin) {
  const now = new Date(`${data.fixedTime}Z`);
  await positionCourses(prisma, data, demoId, org);
  await assignmentRules(prisma, data, demoId, org);
  await competencies(prisma, data, demoId, org);
  await history(prisma, data, demoId, org, admin, now);
  await userFields(prisma, demoId, org, now);
}
