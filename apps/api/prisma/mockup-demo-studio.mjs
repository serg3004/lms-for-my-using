// Stage 28.11: the documents the studio screens of the reference open: the longread «Добро пожаловать в команду»
// and the items of the check-list «Открытие смены».
// Stage 28.14: the three folders of each studio list of the reference with what lies in them.

const text = (value) => ({ runs: [{ text: value }] });
const bullets = (values) => ({ ordered: false, items: values.map((value) => ({ level: 1, runs: [{ text: value }] })) });

const CHAPTERS = [
  ['Добро пожаловать в команду!', [
    ['heading', { level: 2, ...text('Мы рады, что вы с нами') }],
    ['paragraph', text('Это ваш путеводитель по первому рабочему дню: пропуск, наставник, карта магазина.')],
    ['list', bullets(['Получите пропуск у администратора', 'Познакомьтесь с наставником', 'Пройдите по залу с картой магазина'])],
  ]],
  ['Первый день', [
    ['paragraph', text('В конце дня обсудите с наставником вопросы и план на неделю.')],
    ['note', { tone: 'info', ...text('Если что-то непонятно, спросите: это нормальная часть первого дня.') }],
  ]],
];

const ITEMS = [
  'Рабочее место чистое и свободное',
  'Средства защиты на месте',
  'Инструкции доступны сотруднику',
  'Оборудование исправно',
  'Сотрудник знает порядок действий при ЧС',
  'Журнал заполнен',
];

const FOLDERS = ['Онбординг', 'Безопасность', 'Продажи и сервис'];

/** The longreads of the reference besides the welcome one: title, folder, what the first page says. */
const LONGREADS = [
  ['showcase', 'Витрина возможностей студии', 0, 'Все блоки и эффекты студии на одной странице.'],
  ['cash', 'Безопасность на кассе', 1, 'Правила работы с наличными и порядок при расхождении.'],
  ['objections', 'Работа с возражениями', 2, 'Как отвечать на сомнения клиента спокойно и по делу.'],
  ['fire', 'Пожарная безопасность: что делать', 1, 'Эвакуация, огнетушитель и номера служб.'],
  ['service', 'Стандарты сервиса', 2, 'Что мы обещаем каждому клиенту: приветствие, скорость, забота.'],
];
/** Folder of the check-lists (by their order in `mockup-demo-checks.mjs`) and of the tests (by their id in the data). */
const CHECKLIST_FOLDERS = [0, 1, 2, 0];
const TEST_FOLDERS = { t1: 0, t2: 1, t4: 2 };

const folderRows = (demoId, org, admin, kind, extra = {}) => FOLDERS.map((name, i) => ({
  id: demoId('folder', `${kind}:${name}`), organizationId: org, name, color: 'orange', createdBy: admin, createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, i)), ...extra,
}));

async function seedStudioFolders(prisma, demoId, org, admin) {
  const folder = (kind, index) => demoId('folder', `${kind}:${FOLDERS[index]}`);
  await prisma.libraryFolder.createMany({ data: folderRows(demoId, org, admin, 'longread', { scope: 'longread' }), skipDuplicates: true });
  await prisma.checklistFolder.createMany({ data: folderRows(demoId, org, admin, 'checklist'), skipDuplicates: true });
  await prisma.assessmentFolder.createMany({ data: folderRows(demoId, org, admin, 'test'), skipDuplicates: true });
  await prisma.longread.updateMany({ where: { id: demoId('longread', 'welcome'), folderId: null }, data: { folderId: folder('longread', 0) } });
  await prisma.longread.createMany({
    data: LONGREADS.map(([key, title, index]) => ({ id: demoId('longread', key), organizationId: org, title, slug: `demo-${key}`, folderId: folder('longread', index), createdBy: admin })),
    skipDuplicates: true,
  });
  await prisma.longreadDocument.createMany({ data: LONGREADS.map(([key]) => ({ id: demoId('longread-document', key), organizationId: org, longreadId: demoId('longread', key) })), skipDuplicates: true });
  await prisma.longreadChapter.createMany({
    data: LONGREADS.map(([key, title]) => ({ id: demoId('longread-chapter', key), organizationId: org, documentId: demoId('longread-document', key), order: 0, title, anchor: 'chapter-1' })),
    skipDuplicates: true,
  });
  await prisma.longreadBlock.createMany({
    data: LONGREADS.map(([key, , , lead]) => ({ id: demoId('longread-block', key), organizationId: org, chapterId: demoId('longread-chapter', key), order: 0, type: 'paragraph', content: text(lead) })),
    skipDuplicates: true,
  });
  for (const [order, index] of CHECKLIST_FOLDERS.entries()) {
    await prisma.checklist.updateMany({ where: { id: demoId('checklist', `${order}`), folderId: null }, data: { folderId: folder('checklist', index) } });
  }
  for (const [test, index] of Object.entries(TEST_FOLDERS)) {
    await prisma.assessment.updateMany({ where: { id: demoId('assessment', test), folderId: null }, data: { folderId: folder('test', index) } });
  }
}

export async function seedStudio(prisma, demoId, org, admin) {
  const longreadId = demoId('longread', 'welcome');
  const documentId = demoId('longread-document', 'welcome');
  await prisma.longread.createMany({ data: [{ id: longreadId, organizationId: org, title: 'Добро пожаловать в команду', slug: 'dobro-pozhalovat', createdBy: admin }], skipDuplicates: true });
  await prisma.longreadDocument.createMany({ data: [{ id: documentId, organizationId: org, longreadId }], skipDuplicates: true });
  await prisma.longreadChapter.createMany({
    data: CHAPTERS.map(([title], order) => ({ id: demoId('longread-chapter', `${order}`), organizationId: org, documentId, order, title, anchor: `chapter-${order + 1}` })),
    skipDuplicates: true,
  });
  await prisma.longreadBlock.createMany({
    data: CHAPTERS.flatMap(([, blocks], chapter) => blocks.map(([type, content], order) => ({
      id: demoId('longread-block', `${chapter}:${order}`), organizationId: org, chapterId: demoId('longread-chapter', `${chapter}`), order, type, content,
    }))),
    skipDuplicates: true,
  });
  const checklistId = demoId('checklist', '0');
  // As in the reference, «Открытие смены» can be passed by a link, and each item can be marked «не применимо».
  await prisma.checklist.updateMany({ where: { id: checklistId }, data: { accessMode: 'free', publicAccess: 'everyone', publicToken: demoId('checklist-link', '0').replaceAll('-', '') } });
  await prisma.checklistItem.createMany({
    data: ITEMS.map((value, order) => ({ id: demoId('checklist-item', `0:${order}`), organizationId: org, checklistId, order, text: value, points: 1, allowSkip: true })),
    skipDuplicates: true,
  });
  await seedStudioFolders(prisma, demoId, org, admin);
}
