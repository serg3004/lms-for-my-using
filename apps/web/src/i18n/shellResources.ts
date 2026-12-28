// Stage 28.1: texts of the common shell: sidebar sections, storage strip, search window, hotkeys, tour, «Getting started» card,
// loading and error screens, «Undo». A text that holds {{name}} keeps the placeholder in every language (see shellResources.spec.ts).

const en = {
  more: 'More',
  section: { account: 'Account', main: 'Main', learning: 'Learning', people: 'People', analytics: 'Analytics', workplaces: 'Workplaces', studio: 'Studio', organization: 'Organization', access: 'Access and security', system: 'System', help: 'Help' },
  entry: { longread: 'Longread', checklist: 'Checklist', test: 'Test', sessions: 'Review session', positions: 'Positions', assignmentRules: 'Auto-assignment', userFields: 'User fields', usersImport: 'Import users' },
  counter: { invited: '{{n}} users have not signed in yet', overdue: '{{n}} overdue assignments', reviews: '{{n}} works wait for a review', dot: 'Something needs attention in this section' },
  storage: { title: 'Storage', value: '{{used}} GB of {{limit}}', label: 'Storage used: {{used}} GB of {{limit}}' },
  role: { owner: 'Account owner' },
  search: {
    title: 'Search everything', placeholder: 'Pages, courses, people, actions', open: 'Open search', empty: 'Nothing found', hint: 'Type a name or choose an action',
    page: 'On this screen', pages: 'Pages', actions: 'Actions', courses: 'Courses', people: 'People', loading: 'Searching...', close: 'Close',
    actionCourse: 'Create a course', actionAssign: 'Assign a course', actionUser: 'Add a user', actionImport: 'Import users', actionReport: 'Open a report', actionKeys: 'Hotkeys', actionTour: 'Tour of the platform',
  },
  keys: { title: 'Hotkeys', search: 'Search and quick actions', help: 'This window', close: 'Close a window or a menu', tab: 'Go to the next element', ok: 'Got it' },
  tour: {
    title: 'Tour of the platform · {{n}} of {{total}}', next: 'Next', back: 'Back', finish: 'Finish', skip: 'Skip',
    steps: [
      { title: 'Sections on the left', text: 'Dashboard, courses, assignments and results. The items depend on your role.' },
      { title: 'Search on Ctrl K', text: 'Finds any section, course or person and runs an action: create a course, assign, open a report.' },
      { title: 'Switch account', text: 'At the top right you can enter as another user: the learner portal or any of their roles.' },
      { title: 'Helper and sound', text: 'The gear turns on the helper, effects and sound. Everything can be turned off.' },
    ],
  },
  onboarding: {
    title: 'Getting started', progress: '{{done}} of {{total}} steps', hide: 'Hide', hideLabel: 'Hide the «Getting started» card', tour: 'Tour in a minute',
    structure: { title: 'Create the structure', text: 'Departments and positions' },
    people: { title: 'Add people', text: 'By hand or by importing a list' },
    course: { title: 'Publish a course', text: 'At least one' },
    assignment: { title: 'Assign learning', text: 'To people, groups or departments' },
  },
  page: {
    loading: 'Loading the page...', loadingSlow: 'This takes longer than usual. Check the connection.',
    errorTitle: 'The page did not open', errorText: 'Something went wrong while opening this page. Your data is safe.', retry: 'Try again', back: 'Back', requestId: 'Request number: {{id}}',
    offlineTitle: 'No connection', offlineText: 'The connection is weak or lost. The page will refresh itself when it returns.',
  },
  undo: { done: 'Deleted', archived: 'Archived', action: 'Undo', restored: 'Action undone', failed: 'Could not undo. Try again.' },
};

const ru = {
  more: 'Ещё',
  section: { account: 'Аккаунт', main: 'Главное', learning: 'Обучение', people: 'Люди', analytics: 'Аналитика', workplaces: 'Рабочие места', studio: 'Студия', organization: 'Организация', access: 'Доступ и безопасность', system: 'Система', help: 'Помощь' },
  entry: { longread: 'Лонгрид', checklist: 'Чек-лист', test: 'Тест', sessions: 'Сессия проверки', positions: 'Должности', assignmentRules: 'Автоназначение', userFields: 'Поля пользователя', usersImport: 'Импорт пользователей' },
  counter: { invited: 'Ещё не входили: {{n}}', overdue: 'Просроченных назначений: {{n}}', reviews: 'Работ ждёт проверки: {{n}}', dot: 'В этом разделе есть что посмотреть' },
  storage: { title: 'Хранилище', value: '{{used}} ГБ из {{limit}}', label: 'Занято в хранилище: {{used}} ГБ из {{limit}}' },
  role: { owner: 'Владелец аккаунта' },
  search: {
    title: 'Поиск по всему', placeholder: 'Страницы, курсы, люди, действия', open: 'Открыть поиск', empty: 'Ничего не найдено', hint: 'Введите название или выберите действие',
    page: 'На этом экране', pages: 'Страницы', actions: 'Действия', courses: 'Курсы', people: 'Люди', loading: 'Ищу...', close: 'Закрыть',
    actionCourse: 'Создать курс', actionAssign: 'Назначить курс', actionUser: 'Добавить пользователя', actionImport: 'Импортировать пользователей', actionReport: 'Открыть отчёт', actionKeys: 'Горячие клавиши', actionTour: 'Тур по платформе',
  },
  keys: { title: 'Горячие клавиши', search: 'Поиск и быстрые действия', help: 'Это окно', close: 'Закрыть окно или меню', tab: 'Перейти к следующему элементу', ok: 'Понятно' },
  tour: {
    title: 'Тур по платформе · {{n}} из {{total}}', next: 'Далее', back: 'Назад', finish: 'Готово', skip: 'Пропустить',
    steps: [
      { title: 'Слева — разделы', text: 'Дашборд, курсы, назначения и результаты. Пункты в меню зависят от вашей роли.' },
      { title: 'Поиск на Ctrl K', text: 'Найдёт любой раздел, курс или человека и выполнит действие: создать курс, назначить, открыть отчёт.' },
      { title: 'Сменить аккаунт', text: 'Сверху справа можно войти как другой пользователь: портал ученика или любая его роль.' },
      { title: 'Помощник и звук', text: 'Шестерёнка включает помощника, эффекты и звук. Всё можно выключить.' },
    ],
  },
  onboarding: {
    title: 'Начало работы', progress: '{{done}} из {{total}} шагов', hide: 'Скрыть', hideLabel: 'Скрыть карточку «Начало работы»', tour: 'Тур за минуту',
    structure: { title: 'Создайте структуру', text: 'Подразделения и должности' },
    people: { title: 'Добавьте людей', text: 'Вручную или импортом списка' },
    course: { title: 'Опубликуйте курс', text: 'Хотя бы один' },
    assignment: { title: 'Назначьте обучение', text: 'Людям, группам или подразделениям' },
  },
  page: {
    loading: 'Страница загружается...', loadingSlow: 'Грузится дольше обычного. Проверьте соединение.',
    errorTitle: 'Страница не открылась', errorText: 'При открытии страницы что-то пошло не так. Ваши данные в сохранности.', retry: 'Повторить', back: 'Назад', requestId: 'Номер запроса: {{id}}',
    offlineTitle: 'Нет соединения', offlineText: 'Связь слабая или пропала. Страница обновится сама, когда она вернётся.',
  },
  undo: { done: 'Удалено', archived: 'Перенесено в архив', action: 'Отменить', restored: 'Действие отменено', failed: 'Не удалось отменить. Попробуйте ещё раз.' },
};

const kk = {
  more: 'Тағы',
  section: { account: 'Аккаунт', main: 'Басты', learning: 'Оқыту', people: 'Адамдар', analytics: 'Аналитика', workplaces: 'Жұмыс орындары', studio: 'Студия', organization: 'Ұйым', access: 'Қолжетімділік және қауіпсіздік', system: 'Жүйе', help: 'Көмек' },
  entry: { longread: 'Лонгрид', checklist: 'Чеклист', test: 'Тест', sessions: 'Тексеру сессиясы', positions: 'Лауазымдар', assignmentRules: 'Автотағайындау', userFields: 'Пайдаланушы өрістері', usersImport: 'Пайдаланушыларды импорттау' },
  counter: { invited: 'Әлі кірмегендер: {{n}}', overdue: 'Мерзімі өткен тағайындаулар: {{n}}', reviews: 'Тексеруді күтетін жұмыстар: {{n}}', dot: 'Бұл бөлімде назар аударатын нәрсе бар' },
  storage: { title: 'Қойма', value: '{{used}} ГБ / {{limit}}', label: 'Қойма толуы: {{used}} ГБ / {{limit}}' },
  role: { owner: 'Аккаунт иесі' },
  search: {
    title: 'Барлығынан іздеу', placeholder: 'Беттер, курстар, адамдар, әрекеттер', open: 'Іздеуді ашу', empty: 'Ештеңе табылмады', hint: 'Атауды теріңіз немесе әрекетті таңдаңыз',
    page: 'Осы экранда', pages: 'Беттер', actions: 'Әрекеттер', courses: 'Курстар', people: 'Адамдар', loading: 'Ізделуде...', close: 'Жабу',
    actionCourse: 'Курс жасау', actionAssign: 'Курсты тағайындау', actionUser: 'Пайдаланушы қосу', actionImport: 'Пайдаланушыларды импорттау', actionReport: 'Есепті ашу', actionKeys: 'Жылдам пернелер', actionTour: 'Платформа бойынша тур',
  },
  keys: { title: 'Жылдам пернелер', search: 'Іздеу және жылдам әрекеттер', help: 'Осы терезе', close: 'Терезені немесе мәзірді жабу', tab: 'Келесі элементке өту', ok: 'Түсінікті' },
  tour: {
    title: 'Платформа туры · {{n}} / {{total}}', next: 'Әрі қарай', back: 'Артқа', finish: 'Дайын', skip: 'Өткізіп жіберу',
    steps: [
      { title: 'Сол жақта — бөлімдер', text: 'Басқару тақтасы, курстар, тағайындаулар және нәтижелер. Мәзір тармақтары рөліңізге байланысты.' },
      { title: 'Ctrl K іздеуі', text: 'Кез келген бөлімді, курсты немесе адамды тауып, әрекетті орындайды: курс жасау, тағайындау, есепті ашу.' },
      { title: 'Аккаунтты ауыстыру', text: 'Жоғарғы оң жақта басқа пайдаланушы ретінде кіруге болады: оқушы порталы немесе оның кез келген рөлі.' },
      { title: 'Көмекші және дыбыс', text: 'Тісті доңғалақ көмекшіні, әсерлерді және дыбысты қосады. Барлығын өшіруге болады.' },
    ],
  },
  onboarding: {
    title: 'Жұмысты бастау', progress: '{{done}} / {{total}} қадам', hide: 'Жасыру', hideLabel: '«Жұмысты бастау» картасын жасыру', tour: 'Бір минуттық тур',
    structure: { title: 'Құрылымды жасаңыз', text: 'Бөлімшелер және лауазымдар' },
    people: { title: 'Адамдарды қосыңыз', text: 'Қолмен немесе тізімді импорттау арқылы' },
    course: { title: 'Курсты жариялаңыз', text: 'Кемінде біреуін' },
    assignment: { title: 'Оқытуды тағайындаңыз', text: 'Адамдарға, топтарға немесе бөлімшелерге' },
  },
  page: {
    loading: 'Бет жүктелуде...', loadingSlow: 'Әдеттегіден ұзақ жүктелуде. Байланысты тексеріңіз.',
    errorTitle: 'Бет ашылмады', errorText: 'Бетті ашу кезінде бірдеңе дұрыс болмады. Деректеріңіз сақталған.', retry: 'Қайталау', back: 'Артқа', requestId: 'Сұрау нөмірі: {{id}}',
    offlineTitle: 'Байланыс жоқ', offlineText: 'Байланыс әлсіз немесе үзілді. Қайта оралғанда бет өзі жаңарады.',
  },
  undo: { done: 'Жойылды', archived: 'Мұрағатқа жіберілді', action: 'Болдырмау', restored: 'Әрекет болдырылмады', failed: 'Болдырмау мүмкін болмады. Қайталап көріңіз.' },
};

const zh = {
  more: '更多',
  section: { account: '账户', main: '主页', learning: '学习', people: '人员', analytics: '分析', workplaces: '工作场所', studio: '工作室', organization: '组织', access: '访问与安全', system: '系统', help: '帮助' },
  entry: { longread: '长文', checklist: '检查清单', test: '测试', sessions: '检查场次', positions: '岗位', assignmentRules: '自动分配', userFields: '用户字段', usersImport: '导入用户' },
  counter: { invited: '尚未登录的用户：{{n}}', overdue: '逾期任务：{{n}}', reviews: '待审核的作业：{{n}}', dot: '此栏目有需要查看的内容' },
  storage: { title: '存储', value: '{{used}} GB / {{limit}}', label: '已用存储：{{used}} GB / {{limit}}' },
  role: { owner: '账户所有者' },
  search: {
    title: '全局搜索', placeholder: '页面、课程、人员、操作', open: '打开搜索', empty: '未找到任何内容', hint: '输入名称或选择一个操作',
    page: '本页面', pages: '页面', actions: '操作', courses: '课程', people: '人员', loading: '搜索中...', close: '关闭',
    actionCourse: '创建课程', actionAssign: '分配课程', actionUser: '添加用户', actionImport: '导入用户', actionReport: '打开报告', actionKeys: '快捷键', actionTour: '平台导览',
  },
  keys: { title: '快捷键', search: '搜索和快捷操作', help: '此窗口', close: '关闭窗口或菜单', tab: '跳到下一个元素', ok: '明白了' },
  tour: {
    title: '平台导览 · 第 {{n}} 步，共 {{total}} 步', next: '下一步', back: '上一步', finish: '完成', skip: '跳过',
    steps: [
      { title: '左侧是栏目', text: '仪表盘、课程、任务和结果。菜单项取决于您的角色。' },
      { title: 'Ctrl K 搜索', text: '可找到任何栏目、课程或人员，并执行操作：创建课程、分配、打开报告。' },
      { title: '切换账户', text: '在右上角可以以其他用户身份进入：学员门户或其任一角色。' },
      { title: '助手与声音', text: '齿轮可开启助手、特效和声音。一切都可以关闭。' },
    ],
  },
  onboarding: {
    title: '开始使用', progress: '已完成 {{done}} / {{total}} 步', hide: '隐藏', hideLabel: '隐藏“开始使用”卡片', tour: '一分钟导览',
    structure: { title: '创建组织结构', text: '部门和岗位' },
    people: { title: '添加人员', text: '手动添加或导入名单' },
    course: { title: '发布课程', text: '至少一门' },
    assignment: { title: '分配学习', text: '分配给人员、小组或部门' },
  },
  page: {
    loading: '页面加载中...', loadingSlow: '加载时间比平时长。请检查网络连接。',
    errorTitle: '页面未能打开', errorText: '打开此页面时出了问题。您的数据是安全的。', retry: '重试', back: '返回', requestId: '请求编号：{{id}}',
    offlineTitle: '没有网络连接', offlineText: '网络较弱或已中断。连接恢复后页面会自动刷新。',
  },
  undo: { done: '已删除', archived: '已归档', action: '撤销', restored: '操作已撤销', failed: '无法撤销，请重试。' },
};

export const shellResources = { en, ru, kk, zh };
