// Stage 28.11: the documents the studio screens of the reference open: the longread «Добро пожаловать в команду»
// and the items of the check-list «Открытие смены».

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
  await prisma.checklistItem.createMany({
    data: ITEMS.map((value, order) => ({ id: demoId('checklist-item', `0:${order}`), organizationId: org, checklistId, order, text: value, points: 1 })),
    skipDuplicates: true,
  });
}
